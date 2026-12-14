<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { moveLabel, otherSide, outcomeOfLine, playUci, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { SameMove } from '@chess-coach/shared/same-move';
  import Board from '../components/Board.svelte';
  import Diagram from '../components/Diagram.svelte';
  import PracticeSteps from '../components/PracticeSteps.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import MoveList from '../components/MoveList.svelte';
  import OtherMove from '../components/OtherMove.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import VariationBar from '../components/VariationBar.svelte';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { foldOpen, rememberFold } from '../lib/folds.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { describe, gameRound, learnRounds, type Trial } from '../lib/same-move-practice.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  let { fromReview, onback }: { fromReview?: SameMove; onback?: () => void } = $props();

  const rounds = $derived(fromReview ? [gameRound(fromReview)] : learnRounds());
  const side = $derived(fromReview?.side ?? 'black');
  const ours = $derived(SIDE_NAMES[side]);
  const theirs = $derived(SIDE_NAMES[otherSide(side)]);
  let phase = $state<'choose' | 'results' | 'find' | 'other' | 'found' | 'write' | 'replay'>('choose');
  let part = $state(0);
  let reached = $state(0);
  let board = $state(0);
  let task = $state(0);
  let hint = $state(false);
  let flipped = $state(false);
  let explanation = $state('');
  let answers = $state<Record<string, PlayedMove>>({});
  const replies = ['line', 'also', 'accepted'] as const;
  let reply = $state<typeof replies[number]>('line');
  let panel = $state<HTMLElement>();
  let mainBoard = $state<ReturnType<typeof Board>>();
  const line = new Line();
  const variation = new Variation();
  const shown = $derived(variation.active ? variation.line : line);
  const last = $derived(shown.lastMove);

  const round = $derived(rounds[part]!);
  const replay = $derived(phase === 'replay');
  const stage = $derived(fromReview ? 'Your game' : ['First pair', 'New pair', 'One more position'][part]);
  const boards = $derived(replay && round.extra ? [...round.boards, round.extra] : round.boards);
  const trial = $derived(boards[board]!);
  const moves = $derived(trial[reply] ?? trial.line);
  // After accepting on f2, compare the longer line through …Nxg5.
  const compareAt = $derived(trial.accepted && reply === 'accepted' ? round.extra!.accepted!.length : round.compareAt);
  const question = $derived(trial.questions[task]);
  const pick = $derived(answers[trial.opponent.uci]);
  const alternatives = $derived.by(() => {
    if (!replay) return [];
    const choices = [trial.preferred, trial.other];
    if (pick && !choices.includes(pick.uci)) choices.push(pick.uci);
    return choices.filter(uci => uci !== moves[0]!.uci).map(uci => playUci(trial.opponent.fenAfter, uci)!);
  });
  const unchosen = $derived(boards.findIndex(b => !answers[b.opponent.uci]));
  const looking = $derived(!replay && !line.atEnd && !(phase === 'choose' && line.cursor === 1));
  const role = $derived(question && ['find', 'other', 'found', 'write'].includes(phase)
    ? turnOf(moves[question.at]!.fenBefore) : side);
  const orientation = $derived(flipped ? otherSide(role) : role);
  const waiting = $derived(phase === 'find' && line.atEnd);
  // The opponent move already starts the displayed line. Count it exactly once,
  // and only if we haven't stepped back to the position before it.
  function historyAt(cursor: number) {
    return {
      startFen: trial.start.startFen,
      moves: [...trial.start.moves.slice(0, -1), ...line.moves.slice(0, cursor)],
    };
  }
  const branch = $derived(variation.from ?? line.cursor);
  const history = $derived(historyAt(branch));

  // Try instead always branches after the opponent’s move. The replay
  // cursor can be further on and is the place Back to replay must restore.
  function tryInstead(uci: string): void {
    variation.play(uci, { cursor: 1, fen: trial.opponent.fenAfter, history: historyAt(1) });
  }
  const ended = $derived(replay && outcomeOfLine(history.startFen, [
    ...history.moves,
    ...(variation.active ? shown.moves.slice(0, shown.cursor) : []),
  ]));
  const refusal = $derived.by(() => {
    if (ended) return 'The game ends here. Step back to try a different move.';
    if (replay || waiting || (phase === 'choose' && line.cursor === 1)) return '';
    if (looking) return 'Go back to the latest move to continue.';
    if (phase === 'choose') return 'Step back to change your move.';
    if (phase === 'other') return 'Choose Try again to play a different move.';
    return 'Finish the comparison to try your own lines.';
  });

  function label(move: PlayedMove): string {
    return moveLabel(move.fenBefore, move.san);
  }

  // Always show the two starting positions until both choices are in.
  // In replay, stepping on the main board advances both diagrams together.
  function diagramFen(b: Trial): string {
    if (!replay) return b.opponent.fenAfter;
    if (!line.cursor) return b.opponent.fenBefore;
    const continuation = b[reply] ?? b.line;
    return continuation[Math.min(line.cursor - 2, continuation.length - 1)]?.fenAfter ?? b.opponent.fenAfter;
  }

  function resetPanel(): void {
    sheet.full = false;
    const active = document.activeElement;
    const keyboard = active?.matches('button:focus-visible:not([data-square])');
    void tick().then(() => {
      panel?.scrollTo(0, 0);
      // Keep the keyboard with the task when a step replaces its own button.
      if (!keyboard || active?.isConnected) return;
      if (waiting || phase === 'choose' || replay) mainBoard?.focus();
      else panel?.querySelector<HTMLElement>(phase === 'write' ? 'textarea' : 'h2')?.focus({ preventScroll: true });
    });
  }

  // Until a move has been tried or requested, it isn't in the line at all.
  // The move list, arrows, step buttons and End key all see the same prefix.
  function show(prefix: PlayedMove[], at?: number): void {
    variation.leave();
    hint = false;
    line.reset(trial.opponent.fenBefore, [trial.opponent.uci, ...prefix.map(m => m.uci)]);
    if (at !== undefined) line.goTo(at);
    resetPanel();
  }

  function select(index: number): void {
    board = index;
    show(pick ? [pick] : []);
  }
  untrack(() => select(0));

  function choose(uci: string): void {
    const move = playUci(trial.opponent.fenAfter, uci);
    if (!move) return;
    answers[trial.opponent.uci] = move;
    show([move]);
  }

  function change(): void {
    delete answers[trial.opponent.uci];
    show([]);
  }

  function compare(): void {
    if (unchosen !== -1) return select(unchosen);
    phase = 'results';
    select(0);
  }

  function ask(index: number, next: number): void {
    board = index;
    task = next;
    phase = 'find';
    flipped = false;
    show(moves.slice(0, question!.at));
  }

  function answer(uci: string): void {
    if (!question || !line.play(uci)) return;
    if (trial.also && task === 0) reply = uci === trial.also[question.at]?.uci ? 'also' : 'line';
    phase = uci === moves[question.at]!.uci ? 'found' : 'other';
    resetPanel();
  }

  function showAnswer(): void {
    ask(board, task);
    answer(moves[question!.at]!.uci);
  }

  function play(uci: string): void {
    if (replay) {
      const to = variation.gameStep(uci, line.moves, branch);
      if (to !== null) return go(to);
      variation.play(uci, { cursor: branch, fen: shown.fen, history });
    } else if (waiting) answer(uci);
    else if (phase === 'choose') choose(uci);
  }

  function go(to: number | Step): void {
    if (typeof to === 'number') {
      variation.leave();
      line.goTo(to);
    } else stepLine(shown, to);
  }

  function replayBoard(index: number, which = part, cursor?: number): void {
    phase = 'replay';
    part = which;
    board = index;
    task = 0;
    show(moves, cursor ?? (compareAt ?? 1) + 1);
  }

  function proceed(): void {
    if (trial.questions[task + 1]) ask(board, task + 1);
    else if (round.boards[board + 1]) ask(board + 1, 0);
    else if (part === 0) {
      phase = 'write';
      resetPanel();
    } else replayBoard(0);
  }

  function begin(next: number): void {
    if (!next) {
      answers = {};
      reply = 'line';
      explanation = '';
    }
    phase = 'choose';
    flipped = false;
    task = 0;
    part = reached = next;
    select(0);
  }

  function arrow(move: PlayedMove, kind: 'played' | 'reply'): BoardArrow {
    return { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), kind,
      label: `${kind === 'played' ? 'Move played' : 'Possible reply'}: ${move.san}` };
  }

  const arrows = $derived.by(() => {
    if (!replay || variation.active || !last) return [];
    const next = line.moves[line.cursor];
    const reply = next && line.cursor === (compareAt ?? -1) + 1 && next.san.includes('x');
    return [...(reply ? [arrow(next, 'reply')] : []), arrow(last, 'played')];
  });
  const highlights = $derived(phase === 'found' && line.atEnd ? question?.highlights ?? [] : []);
  const nextAction = $derived.by(() => {
    if (trial.questions[task + 1]) return `Try ${moves[question!.at + 1]!.san}`;
    const next = round.boards[board + 1];
    if (next) return `Play after ${next.opponent.san}`;
    return part === 0 ? 'Explain the difference' : 'See the difference';
  });
</script>

{#snippet boardsToTry(list: Trial[])}
  <div class="switches" role="group" aria-label="Compare positions">
    {#each list as b, i (i)}
      <button type="button" class="secondary" aria-pressed={board === i}
        aria-label={`After ${label(b.opponent)}`} onclick={() => replay ? replayBoard(i, part, line.cursor) : select(i)}>
        <span class="name">
          <span class="letter" aria-hidden="true">{i === 0 ? 'A' : 'B'}</span>
          <strong>{label(b.opponent)}</strong>
          {#if !replay && board !== i && answers[b.opponent.uci]}<span class="picked">{answers[b.opponent.uci]!.san}</span>{/if}
        </span>
        <span class="preview" aria-hidden="true">
          <Diagram fen={diagramFen(b)} {orientation} label={`After ${label(b.opponent)}`} />
        </span>
      </button>
    {/each}
  </div>
{/snippet}

{#snippet steps(which: 'back' | 'on')}
  <StepButtons only={which} onfirst={() => go('first')} onprevious={() => go('previous')}
    onnext={() => go('next')} onlast={() => go('last')} />
{/snippet}

<section class="screen board-screen same" class:sheet-full={sheet.shown}>
  <header class="frame-head">
    <h1 aria-label={variation.active ? 'Your own line' : 'Would you still play it?'}>
      {#if variation.active}Your own line{:else}<span class="long-title">Would you still play it?</span><span class="short-title">Still play it?</span>{/if}
    </h1>
    <p class="head-line">{fromReview ? 'Your Review' : stage} · {SIDE_NAMES[role]}</p>
    <div class="frame-tools">
      {#if variation.active}
        <VariationBar place="header" back="Back to replay" onback={() => go(line.cursor)} />
      {:else if onback}
        <button type="button" class="secondary" aria-label="Back to Review" onclick={onback}><span class="long">Back to</span><span class="short" aria-hidden="true">←</span> Review</button>
      {:else}
        <a href="#/learn" aria-label="Back to Learn"><span class="long">Back to</span><span class="short" aria-hidden="true">←</span> Learn</a>
      {/if}
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <Board
          bind:this={mainBoard}
          label="Comparison board"
          fen={shown.fen}
          {orientation}
          movable={refusal ? 'none' : replay ? 'both' : role}
          {refusal}
          lastMove={last && (phase !== 'choose' || line.cursor > 1) ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : undefined}
          {arrows}
          {highlights}
          gradeMark={variation.active ? variation.mark : undefined}
          onmove={play}
        />
      </div>
    </div>
    <div class="side panel">
      <SheetHandle />
      {#if variation.active}<VariationBar place="panel" back="Back to replay" onback={() => go(line.cursor)} />{/if}
      <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
        {#if variation.active}
          <MoveList moves={line.moves} cursor={branch} ongoto={go}
            variation={{ from: branch, moves: shown.moves, grades: variation.grades, cursor: shown.cursor, ongoto: (to) => shown.goTo(to) }} />
          {#if ended}<p role="status">The game ends here. Step back to try another move.</p>{/if}
        {:else}
          <div class="progress">
            <PracticeSteps labels={['Choose', 'Play', 'Replay']} current={phase === 'choose' ? 0 : replay ? 2 : 1} />
          </div>
          <p class="stage" class:compact={phase === 'results' || (phase === 'choose' && boards.length > 1)}>
            <span>{stage}</span>
            {#if phase === 'choose'}
              <span>{boards.length === 1 ? label(trial.opponent) : `${board + 1} of ${boards.length}`}</span>
            {:else if !replay && phase !== 'results'}
              <span>After {label(trial.opponent)}</span>
            {:else if replay}
              <span>Replay a variation</span>
            {/if}
          </p>

          {#if looking}
            <h2 tabindex="-1">{line.cursor ? 'Looking back' : `Before ${theirs} moved`}</h2>
            <p>You can step through the moves so far.</p>
          {:else if phase === 'choose'}
            {#if boards.length > 1}{@render boardsToTry(boards)}{/if}
            <div class="prompt" class:compact={boards.length > 1} aria-live="polite">
              <h2 tabindex="-1">What would you play as {ours}?</h2>
              <p>{boards.length > 1 ? 'Choose twice before you see the replies.' : 'Try the same decision after a different move.'}</p>
            </div>
            <div class="choices" role="group" aria-label={`${ours}’s choices`}>
              {#each round.choices as uci (uci)}
                {@const option = playUci(trial.opponent.fenAfter, uci)!}
                {@const detail = describe(option)}
                <button type="button" class="secondary" aria-pressed={pick?.uci === uci} onclick={() => choose(uci)}>
                  <img src={detail.image} alt="" />
                  <span><strong>{option.san}</strong><small>{detail.text}</small></span>
                </button>
              {/each}
            </div>
            {#if pick}
              <div class="pick" role="status">
                <span>{#if round.choices.includes(pick.uci)}Move chosen{:else}Your move <strong>{pick.san}</strong>{/if}</span>
                <button type="button" class="secondary" onclick={change}>Change move</button>
              </div>
            {:else}
              <p class="muted">Or play your own move on the board.</p>
            {/if}
            <details class="guide muted" open={foldOpen('same-move-notation', false)}
              ontoggle={(e) => rememberFold('same-move-notation', e.currentTarget.open)}>
              <summary>How moves are written · Quick guide</summary>
              <p>K means king, Q queen, R rook, B bishop and N knight. Pawns have no letter. The last square is where the piece lands.</p>
              <p>An x means a capture, + means check and # means checkmate. An extra letter tells you which piece moved.</p>
            </details>
          {:else if phase === 'results'}
            <h2 tabindex="-1">The Engine compared two moves</h2>
            <div class="results" role="group" aria-label="Your choices and the Engine’s preference">
              <div class="labels"><span>After</span><span>Engine prefers</span><span>Your choice</span></div>
              {#each boards as b, i (i)}
                {@const chosen = answers[b.opponent.uci]!}
                <button type="button" class="secondary" aria-pressed={board === i} onclick={() => select(i)}>
                  <span><strong>{label(b.opponent)}</strong><small>{b.inGame ? 'Game' : 'Variation'}</small></span>
                  <strong>{playUci(b.opponent.fenAfter, b.preferred)!.san}</strong>
                  {#if chosen.uci === b.preferred}<strong class="match">Same</strong>{:else}<span>{chosen.san}</span>{/if}
                </button>
                {#if !round.choices.includes(chosen.uci)}
                  <OtherMove move={chosen} start={b.start} />
                {/if}
              {/each}
            </div>
            <p>Other moves may work too.
              {#if part === 0}
                {@const game = round.boards.find(b => b.inGame)!}
                {fromReview ? 'You' : ours} played {playUci(game.opponent.fenAfter, game.other)!.san} after {game.opponent.san}.
                {#if !fromReview}Black went on to win.{/if}
              {/if}
            </p>
            <p class="clue">
              {#if round.extra}
                What if Black tries the check anyway?
              {:else if round.compareAt}
                Try {trial.line[0]!.san} on both boards. Look for a reply that changes.
              {:else}
                Try the other choice on each board. See what {theirs} can play.
              {/if}
            </p>
          {:else if phase === 'write'}
            <h2 tabindex="-1">What changed between the boards?</h2>
            <label>
              Put it in your own words
              <textarea bind:value={explanation} rows="3" placeholder="I would look for…" maxlength="600"
                onfocus={() => sheet.pullUp()}></textarea>
            </label>
            <p class="muted">Optional. Your note stays here until you leave or start again.</p>
          {:else if replay}
            {@render boardsToTry(boards)}
            <div aria-live="polite">
              {#if trial.accepted && reply === 'accepted'}
                <h2 tabindex="-1">What if White accepts?</h2>
                <p>White can’t take back on e4. Even so, after Kg1 and Nxg5 the pawn on b5 can still take the knight on c6.</p>
              {:else}
                <h2 tabindex="-1">{round.title}</h2>
                <p>{round.difference}</p>
                {#if round.extra}<p>Before you sacrifice a piece, check what happens if they take it and if they leave it.</p>{/if}
              {/if}
            </div>
            {#if explanation.trim() && part === 0}
              <div class="note"><strong>Your explanation</strong><p>{explanation}</p></div>
            {/if}
          {:else if question}
            <div aria-live="polite">
              {#if phase === 'found'}
                <h2 tabindex="-1">{question.heading}</h2>
                <p>{question.answer}</p>
              {:else if phase === 'other' && last}
                <h2 tabindex="-1">A different move</h2>
                <OtherMove start={trial.start} after={line.moves.slice(1, -1)} move={last} />
                {#if trial.also && task === 0 && last.san.includes('x')}
                  <p>You took the bishop. Can you get out of check and leave it on the board?</p>
                {:else if trial.also && task === 0}
                  <p>You left the bishop on f2. Can the king also attack it?</p>
                {:else}
                  <p>Try another idea or see the move in this line.</p>
                {/if}
              {:else}
                <h2 tabindex="-1">{question.ask}</h2>
                <p>Play one move for <strong>{SIDE_NAMES[role]}</strong> on the board.</p>
                {#if hint}<p class="clue">{question.hint}</p>{/if}
              {/if}
            </div>
            {#if phase === 'other' || waiting}
              {@const offer = phase === 'other' || hint}
              <button type="button" class="secondary" onclick={() => { if (offer) showAnswer(); else hint = true; }}>{offer ? 'Show one move' : 'Hint'}</button>
            {/if}
          {/if}

          {#if !['choose', 'results'].includes(phase) || looking}
            <div class="moves-row" role="group" aria-label="Replay moves">
              <button type="button" class="secondary" aria-current={!line.cursor ? 'step' : undefined} onclick={() => go(0)}>Start</button>
              {#each line.moves as move, i (i)}
                <button type="button" class="secondary" aria-label={label(move)}
                  aria-current={line.cursor === i + 1 ? 'step' : undefined} onclick={() => go(i + 1)}>{move.san}</button>
              {/each}
            </div>
          {/if}
          {#if replay}
            {#if trial.accepted}
              <div class="replies" role="group" aria-label="White’s replies">
                <span>White’s reply</span>
                {#each replies as id (id)}
                  <button type="button" class="secondary" aria-pressed={reply === id} onclick={() => { reply = id; replayBoard(board); }}>
                    {trial[id]![1]!.san}
                  </button>
                {/each}
              </div>
            {/if}
            <p class="muted">Step through the line or move a piece to try your own idea.</p>
            <div class="replies" role="group" aria-label="Try another move">
              {#each alternatives as move (move.uci)}
                <button type="button" class="secondary" onclick={() => tryInstead(move.uci)}>Try {move.san} instead</button>
              {/each}
            </div>
            {#if reached > 0}
              <label class="earlier">Replay a comparison
                <select value={part} onchange={(e) => replayBoard(0, Number(e.currentTarget.value))}>
                  {#each rounds.slice(0, reached + 1) as r, i (i)}
                    <option value={i}>{r.title}</option>
                  {/each}
                </select>
              </label>
            {/if}
            {#if !fromReview}
              <p class="credit muted">Position from a Lichess game · CC0</p>
            {/if}
          {/if}
        {/if}
      </div>
      <div class="thumb-bar">
        <div class="thumb-row">
          {@render steps('back')}
          {#if variation.active}
            <span>{ended ? 'Game over' : `${SIDE_NAMES[turnOf(shown.fen)]} to move`}</span>
          {:else if looking}
            <button type="button" onclick={() => go('last')}>Back to the latest move</button>
          {:else if phase === 'choose'}
            {#if pick}
              <button type="button" onclick={compare}>{unchosen === -1 ? 'Compare choices' : 'Next board'}</button>
            {:else}
              <span>{ours} to move</span>
            {/if}
          {:else if phase === 'results'}
            <button type="button" onclick={() => ask(0, 0)}>Play the line</button>
          {:else if phase === 'other'}
            <button type="button" onclick={() => ask(board, task)}>Try again</button>
          {:else if phase === 'found'}
            <button type="button" onclick={proceed}>{nextAction}</button>
          {:else if phase === 'write'}
            <button type="button" onclick={() => replayBoard(0)}>See the difference</button>
          {:else if replay}
            {#if rounds[reached + 1]}
              <button type="button" onclick={() => begin(reached + 1)}>{reached === 0 ? 'Try two new boards' : 'Try one more position'}</button>
            {:else}
              <button type="button" class="secondary" onclick={() => begin(0)}>Start again</button>
            {/if}
          {:else}
            <span>{SIDE_NAMES[role]} to move</span>
          {/if}
          {@render steps('on')}
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  .same { --phone-reserve: 21rem; }
  .progress { display: contents; }
  .short-title, .short { display: none; }
  @container board-tools (max-width: 20.5rem) {
    .long-title { display: none; }
    .short-title { display: inline; }
  }
  .frame-tools a { font-size: 0.9rem; padding-inline: 0.45rem; }
  p, h2 { margin: 0; }
  h2 { font: bold 1.45rem/1.2 var(--title); letter-spacing: -0.015em; }
  h2 + p, p + p, .guide p { margin-top: 0.45rem; }
  .stage { display: flex; justify-content: space-between; gap: 0.4rem; align-items: baseline; color: var(--muted); font-size: 0.9em; }
  .stage span:first-child { font-weight: 650; color: var(--accent); }
  .switches, .choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
  .switches button, .choices button { display: flex; align-items: center; gap: 0.55rem; text-align: left; padding-inline: 0.6rem; }
  .switches button { flex-direction: column; justify-content: center; }
  .switches button, .choices button, .results button { min-width: 0; background: var(--panel); }
  .switches .name strong, .choices span { min-width: 0; overflow-wrap: anywhere; }
  .switches .name { display: flex; align-items: center; gap: inherit; width: 100%; }
  .preview { display: none; width: min(100%, 11rem); }
  .sheet-full .preview { display: block; }
  @media (min-width: 821px) and (min-height: 700px) {
    .preview { display: block; }
  }
  .letter { flex: none; color: var(--muted); border-radius: 50%; background: var(--bg); font-size: 0.85em; font-weight: 650; width: 1.8em; line-height: 1.8em; text-align: center; }
  [aria-pressed='true'] .letter { color: var(--accent-text); background: var(--accent); }
  .picked { color: var(--muted); margin-left: auto; font-size: 0.85em; }
  .choices button { padding-block: 0.85rem; }
  .choices img { flex: none; width: 2.6rem; height: 2.6rem; padding: 0.1rem; border-radius: 0.25rem; background: var(--square-light); }
  .choices strong { font-size: 1.15em; }
  small { display: block; color: var(--muted); font-size: 0.86em; }
  button.secondary:hover { background: var(--bg); }
  button[aria-pressed='true'], button[aria-current] {
    border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--soft); color: var(--accent);
  }
  .pick { display: flex; justify-content: space-between; align-items: center; }
  .guide { border-top: var(--hair) solid var(--line); font-size: 0.9em; }
  .guide summary { cursor: pointer; display: list-item; min-height: var(--tap); padding-block: 0.7rem; color: var(--accent); font-weight: 600; }
  .results { display: grid; gap: 0.45rem; }
  .results button, .labels { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 0.2rem; padding-inline: 0.6rem; align-items: center; text-align: left; }
  .labels { color: var(--muted); font-size: 0.85em; }
  .match { color: var(--accent); }
  .clue, .note { border-left: 3px solid var(--accent); padding: 0.65rem 0.8rem; background: var(--soft); }
  .note p { margin-top: 0.2em; overflow-wrap: anywhere; white-space: pre-wrap; }
  textarea { display: block; width: 100%; margin-top: 0.35rem; resize: vertical; font-size: 1rem; }
  .moves-row { display: flex; gap: 0.25rem; flex-wrap: wrap; }
  .moves-row button { min-width: var(--tap); padding-inline: 0.3rem; flex: 1 0 auto; }
  .replies { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
  .replies button { flex: 1 0 auto; }
  .earlier { display: flex; gap: 0.4rem; align-items: center; flex-wrap: wrap; }
  .earlier select { flex: 1; min-width: 0; max-width: 100%; }
  .credit { font-size: 0.8em; }
  .thumb-row > :is(button:not(:global(.step)), span) { flex: 5 1 auto; padding-inline: 0.45rem; }
  .thumb-row > span { color: var(--muted); text-align: center; font-size: 0.9em; }
  .thumb-bar { flex: none; }
  .thumb-row > button:not(:global(.step)) { min-height: var(--tap); line-height: 1.15; }
  @media (min-width: 821px) and (min-height: 560px) {
    .stage { display: none; }
    .stage:not(.compact):not(:has(+ .switches)) { display: flex; }
    .stage span:first-child { display: none; }
    .stage span:last-child { color: var(--muted); font-size: 0.85rem; font-weight: 600; }
    .same { --board-cap: min(calc(100vw - 29rem), calc(var(--screen-max) - 29rem), 760px); }
    .same .panel-body { gap: 0.8rem; }
    .stage { padding-bottom: 0.55rem; border-bottom: var(--hair) solid var(--line); }
    .same .panel-body button, .same .thumb-row :global(button) { min-height: var(--tap); }
    .same .thumb-row :global(button) { min-width: var(--tap); }
    .prompt { margin-top: 0.55rem; }
    .choices button { padding-block: 1rem; }
  }
  @media (max-width: 820px), (max-height: 559px) {
    .head-line, .progress { display: none; }
    .short { display: inline; }
    .long { display: none; }
    .panel-body { gap: 0.5rem; }
    .choices, .switches { gap: 0.45rem; }
    .choices button, .switches button { gap: 0.35rem; padding: 0.45rem; }
    .choices img { width: 2rem; height: 2rem; }
    .moves-row { gap: 0.16rem; }
    .moves-row button { padding-inline: 0.2rem; }
    h2 { font-size: 1.08rem; }
    .frame-tools a { min-width: var(--tap); }
  }
  @media (max-width: 820px) and (max-height: 760px), (max-height: 559px) {
    .panel-body { gap: 0.35rem; }
    .stage { font-size: 0.8em; }
    .stage.compact, .prompt.compact p { display: none; }
    .results { gap: 0.3rem; }
    .results button { padding-block: 0.15rem; }
    h2 + p { margin-top: 0.15rem; }
    .choices img { width: 1.7rem; height: 1.7rem; }
    .choices button { padding-block: 0.25rem; }
  }
  @media (max-width: 359px) {
    h2 { font-size: 0.95rem; }
    .stage, .switches, .choices, .moves-row { font-size: 0.9em; }
    .switches button { gap: 0.25rem; padding-inline: 0.25rem; }
    .switches .letter { display: none; }
  }
</style>
