<script lang="ts">
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import { onDestroy, untrack } from 'svelte';
  import type { GradedMove } from '@chess-coach/shared/analysis';
  import { moveLabel, otherSide, outcomeOfLine, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import { isBadGrade } from '@chess-coach/shared/grader';
  import { checkChoice, checkingTrade, continuation, MAX_PLAN, positionAt, testPlan, type PlanStart, type PlanTest } from '@chess-coach/shared/test-plan';
  import Board from '../components/Board.svelte';
  import CoachPanel from '../components/CoachPanel.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import FlipButton from '../components/FlipButton.svelte';
  import GradeBadge from '../components/GradeBadge.svelte';
  import SheetHandle from '../components/SheetHandle.svelte';
  import SheetStrip from '../components/SheetStrip.svelte';
  import StepButtons from '../components/StepButtons.svelte';
  import ThumbBar from '../components/ThumbBar.svelte';
  import { askAbout } from '../lib/ask.ts';
  import { CoachThread } from '../lib/coach.svelte.ts';
  import { analyseForCoach } from '../lib/engine/engine.svelte.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { gradeMark } from '../lib/grades.ts';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { boardNote, delayedCapture, demonstration, ending, example, missedMate, queenRaid, rematch, sameIdea } from '../lib/plan.ts';
  import { sheet } from '../lib/sheet.svelte.ts';
  import { stepLine, Variation, type Step } from '../lib/variation.svelte.ts';

  interface Props {
    start?: PlanStart;
    draft?: Line;
    back?: string;
    onback?: () => void;
  }

  let { start = example, draft, back = 'Learn', onback = () => (location.hash = '#/learn') }: Props = $props();
  const initial = untrack(() => start);
  let here = $state.raw(initial);
  const fen = $derived(positionAt(here));
  const side = $derived(turnOf(fen));
  let guided = $state(initial === example);
  const plan = untrack(() => draft) ?? new Line(positionAt(initial), queenRaid);
  if (initial === example) plan.goTo(0);
  let result = $state.raw<PlanTest>();
  const challenge = $derived(result?.challenge);
  const split = $derived(challenge?.index ?? plan.moves.length);
  const fork = $derived({ startFen: here.startFen, moves: [...here.moves, ...plan.moves.slice(0, split)] });
  const asker = $derived(SIDE_NAMES[turnOf(positionAt(fork))]);
  const answer = new Line();
  const attemptLine = new Line();
  let illustrative = $state(false);
  const repeatCheck = $derived(here === example && challenge?.best.uci === 'f8b4' && challenge.index === 3 &&
    plan.moves.length === queenRaid.length && plan.moves.every((m, i) => m.uci === queenRaid[i]));
  const delay = $derived(delayedCapture(positionAt(fork), plan.moves[split]?.uci, answer.moves.slice(split)));
  let guess = $state.raw<GradedMove>();
  let revealed = $state(false);
  let active = $state(plan);
  const variation = new Variation();
  const shown = $derived(variation.active ? variation.line : active);
  const last = $derived(shown.lastMove);
  const reached = $derived(last ?? (!variation.active && here === rematch ? rematch.moves.at(-1) : undefined));
  const prefix = $derived(active.moves.slice(0, variation.from ?? active.cursor));
  const path = $derived(variation.active ? [...prefix, ...variation.line.moves.slice(0, variation.line.cursor)] : prefix);
  const over = $derived(ending(outcomeOfLine(here.startFen, [...here.moves, ...path])));
  const before = $derived(plan.moves[split]);
  const defending = $derived(here === rematch && split === 0 && challenge?.best.uci === 'f3d2' && before?.uci === 'd1d2');
  const first = $derived(result?.checked[0]);
  const laterSlip = $derived(result?.checked.find((m, i) => i > 0 && i % 2 === 0 && isBadGrade(m.grade)));
  const guessed = $derived(guess && guess.uci !== before?.uci && guess.uci !== challenge?.best.uci);
  const currentSide = $derived(SIDE_NAMES[turnOf(shown.fen)]);
  const checked = $derived(active === plan || active.cursor <= split ? result?.checked[active.cursor - 1] : undefined);
  const atChoice = $derived(active.cursor === split + 1);
  const original = $derived(plan.moves[split + 1]);
  const defence = $derived(active.moves[split]);
  const idea = $derived(revealed && defence && active !== plan && original ? sameIdea(original, defence.fenAfter) : undefined);
  // A variation can switch defences without changing the selected line.
  // Recheck the threat against the position the Player actually reached.
  const triedIdea = $derived(
    revealed && !over && path.length === split + 2 && original && last &&
    last.uci === original.uci && last.fenBefore !== original.fenBefore
      ? sameIdea(original, last.fenBefore) : undefined,
  );
  const conflict = $derived(result && missedMate(result));
  const onGuess = $derived(atChoice && guess && last?.uci === guess.uci && !variation.active);
  const grade = $derived(checked?.grade ?? (atChoice ? (active === answer ? 'Best' : guess?.grade) : undefined));
  const mark = $derived(variation.active ? variation.mark : gradeMark(last, grade));
  const title = $derived.by(() => {
    if (over) return over;
    if (conflict && !challenge) return 'Look again at the reply.';
    if (!challenge) return 'No big slip in the moves tested.';
    if (!active.cursor && split) return `Try your own move as ${currentSide}.`;
    if (active.cursor <= split) return active.cursor === split ? `What can ${asker} do here?` : 'The lead-up';
    if (active === plan) return atChoice ? `${asker} can do better here.` : 'In the plan';
    if (active === attemptLine) return 'Your line';
    if (delay) return 'A check changes the trade.';
    if (!atChoice) return 'One way it could continue';
    if (challenge.kind === 'further') return 'Look one move further.';
    return challenge.kind === 'repair' ? `Another idea for ${asker}` : `A stronger reply for ${asker}`;
  });
  const note = $derived.by(() => {
    if (triedIdea?.note) return triedIdea.note;
    if (conflict && (!challenge || atChoice)) return conflict;
    if (over) {
      const mate = first?.candidates[0]?.score.mate;
      if (!challenge && mate !== undefined && mate < 0) return `The Engine already saw a forced mate against ${SIDE_NAMES[side]} at the start.`;
      return challenge ? 'That’s how this line ends. You can step back and play a different move.' : 'The Engine found no Mistake or Blunder in the moves tested.';
    }
    if (defending && atChoice) return active === answer
      ? 'Last time only the queen could block. Here the knight on f3 can block on d2, so the queen stays on d1.'
      : 'The bishop can take the queen on d2 again. Is there another way to block?';
    if (active === answer && delay && active.atEnd) return delay;
    if (checked && isBadGrade(checked.grade) && checked.playedScore.mate !== undefined && checked.playedScore.mate < 0) {
      return `After this move the Engine sees a forced mate for ${currentSide}.`;
    }
    if (challenge && active.cursor === split) return 'Choose a move below to compare, or play your own on the board.';
    return boardNote(here, path) || 'Try another move on the board.';
  });
  let flipped = $state(false);
  let changing = $state('');
  let error = $state('');
  let pending = $state('');
  const showingExample = $derived(guided && !changing && !pending && !result);
  let panel = $state<HTMLDivElement>();
  const coach = new CoachThread();
  let attempt = 0;
  onDestroy(() => { attempt++; });

  function focusBoard(): void {
    sheet.full = false;
    panel?.scrollTo(0, 0);
    coach.settle(0, { includeStreaming: true });
    error = '';
  }

  function go(line: Line, cursor: number): void {
    if (line !== variation.line) {
      variation.leave();
      active = line;
    }
    line.goTo(cursor);
    focusBoard();
  }

  function step(where: Step): void {
    if (changing || pending) return;
    const old = shown.cursor;
    stepLine(shown, where);
    if (old !== shown.cursor) focusBoard();
  }

  function edit(): void {
    attempt++;
    pending = '';
    revealed = false;
    result = undefined;
    guess = undefined;
    illustrative = false;
    guided = false;
    coach.reset();
    go(plan, 0);
  }

  function tryAgain(): void {
    here = rematch;
    flipped = false;
    edit();
    plan.reset(fen, ['d1d2', 'b4d2']);
    void run();
  }

  function replacePlan(): void {
    const moves = path.map((m) => m.uci);
    changing = '';
    edit();
    plan.reset(fen, moves);
    void run();
  }

  function compose(uci: string): void {
    changing = '';
    guided = false;
    plan.play(uci);
    focusBoard();
  }

  function move(uci: string): void {
    if (changing || pending || over) return;
    if (revealed) {
      if (challenge && !variation.active && active.cursor === split) {
        const line = [plan, answer, ...(guessed ? [attemptLine] : [])].find((l) => l.moves[split]?.uci === uci);
        if (line) return go(line, split + 1);
      }
      const to = variation.gameStep(uci, active.moves, active.cursor);
      if (to !== null) return go(active, to);
      variation.play(uci, { cursor: active.cursor, fen: active.fen });
      focusBoard();
    } else if (challenge) {
      if (active.cursor === split) void tryReply(uci);
      else go(plan, split);
    } else if (plan.atEnd) {
      if (plan.moves.length < MAX_PLAN) compose(uci);
    } else if (uci === plan.moves[plan.cursor]?.uci) step('next');
    else changing = uci;
  }

  // No search while composing. Stop asking for more positions when the Player
  // leaves or cancels. A late answer cannot reopen an earlier challenge.
  async function run(): Promise<void> {
    const id = ++attempt;
    focusBoard();
    try {
      let positions = 0;
      const test = await testPlan(here, plan.moves.map((m) => m.uci), (position) => {
        if (id !== attempt) throw new Error('Cancelled');
        pending = `The Engine is checking position ${++positions}…`;
        return analyseForCoach(position);
      });
      if (id !== attempt) return;
      result = test;
      if (test.challenge) go(plan, test.challenge.index);
      else {
        revealed = true;
        go(plan, plan.moves.length);
      }
    } catch {
      if (id === attempt) error = 'The Engine couldn’t check that plan. Your moves are still here. Try again.';
    } finally {
      if (id === attempt) pending = '';
    }
  }

  async function tryReply(uci?: string): Promise<void> {
    if (!challenge) return;
    const id = ++attempt;
    focusBoard();
    pending = 'The Engine is checking your move…';
    try {
      const tried = uci ? await checkChoice(fork, challenge.before, uci, analyseForCoach) : undefined;
      if (id !== attempt) return;
      guess = tried;
      const lead = plan.moves.slice(0, split).map((m) => m.uci);
      const engine = demonstration(continuation(fork, challenge.best.pv));
      const trade = before && checkingTrade(fork, challenge.best.uci, before.uci);
      // A deeper search can leave the queen pinned instead of taking it
      // at once. Show the shorter trade, clearly labelled as one example.
      illustrative = !!trade && trade.some((m, index) => engine[index]?.uci !== m.uci) &&
        !!delayedCapture(positionAt(fork), before?.uci, trade);
      const moves = illustrative ? trade! : engine;
      answer.reset(fen, [...lead, ...moves.map((m) => m.uci)]);
      if (tried) {
        const pv = tried.candidates.find((m) => m.uci === tried.uci)?.pv ?? [tried.uci];
        const line = demonstration(continuation(fork, pv));
        attemptLine.reset(fen, [...lead, ...line.map((m) => m.uci)]);
      }
      revealed = true;
      // Keep the move just played on the board, including when it was a mistake.
      go(guessed ? attemptLine : tried && tried.uci === before?.uci ? plan : answer, split + 1);
    } catch {
      if (id === attempt) error = 'The Engine couldn’t check that move. Try again or show the line.';
    } finally {
      if (id === attempt) pending = '';
    }
  }

  async function why(question: string): Promise<void> {
    const history = [...here.moves, ...path.slice(0, -1)];
    // The default question at the fork names both legal moves. The desktop
    // independently checks the comparison, just as for a typed question.
    if (!question && !variation.active && atChoice && challenge && last) {
      const alternative = active === answer ? before?.san : challenge.best.san;
      if (alternative) question = `What if ${asker} played ${alternative} instead of ${last.san}?`;
    }
    await coach.ask({
      job: 'why', fen: last?.fenBefore ?? shown.fen, moveUci: last?.uci,
      recentMoves: history.map((m) => m.san), playerSide: side, hideWinningChances: true,
      ...(question ? { question } : {}),
    }, question || (last ? `Why ${last.san}?` : 'What are the options here?'));
  }

  const blocked = $derived.by(() => {
    if (pending) return 'Wait for the Engine, then try your move again.';
    if (changing) return 'Decide whether to change your plan first.';
    if (challenge && !revealed && plan.cursor !== split) return 'Return to the decision to try a move.';
    if (over) return over;
    if (!result && plan.atEnd && plan.moves.length >= MAX_PLAN) return 'That’s six moves. Test the plan or step back to change it.';
    return '';
  });
</script>

{#snippet steps(part: 'back' | 'on')}
  <StepButtons only={part} onfirst={() => step('first')} onprevious={() => step('previous')} onnext={() => step('next')} onlast={() => step('last')} />
{/snippet}

{#snippet moves(line: Line, offset: number, name: string, end = line.moves.length)}
  <div class="run" class:example={showingExample} role="group" aria-label={name}>
    {#if !showingExample}<strong>{name}</strong>{/if}
    {#each line.moves.slice(offset, end) as m, i (i)}
      {@const ply = offset + i + 1}
      <button type="button" class="secondary" class:target={!revealed && challenge && ply === split + 1} class:mine={revealed && !variation.active && ply === split + 1 && guess?.uci === m.uci}
        title={revealed && !variation.active && ply === split + 1 && guess?.uci === m.uci ? `Your try, ${guess.grade}` : undefined}
        aria-current={shown.cursor === ply && (shown === line || (revealed && !variation.active && line === plan && ply <= split)) ? 'step' : undefined}
        aria-label={moveLabel(m.fenBefore, m.san)} onclick={() => go(line, ply)}>{m.san}</button>
    {/each}
  </div>
{/snippet}

<section class="screen board-screen plan" class:sheet-full={sheet.shown} class:guided={showingExample}>
  <header class="frame-head">
    {#if back === 'Review'}<ReviewReturn {onback} />{/if}
    <h1>Test a plan</h1>
    <p class="head-line">{over ? 'Game over' : `${currentSide} to play`}</p>
    <div class="frame-tools">
      {#if variation.active}
        <button type="button" class="secondary return" aria-label="Back to the plan" onclick={() => go(active, active.cursor)}><span class="wide">Back to the</span><span class="short" aria-hidden="true">←</span> Plan</button>
      {:else if back !== 'Review'}
        <button type="button" class="secondary return" onclick={onback} aria-label={`Back to ${back}`}><span class="wide">Back to</span><span class="short" aria-hidden="true">←</span> {back}</button>
      {/if}
      <FlipButton onflip={() => (flipped = !flipped)} />
    </div>
  </header>
  <div class="board-layout">
    <div class="board-col">
      <div class="board-and-bar">
        <SheetStrip />
        <Board
          fen={shown.fen} orientation={flipped ? otherSide(side) : side}
          label="Plan board" movable={blocked ? 'none' : 'both'} refusal={blocked}
          lastMove={reached ? { from: reached.uci.slice(0, 2), to: reached.uci.slice(2, 4) } : undefined}
          arrows={coach.arrows} highlights={coach.highlights}
          gradeMark={revealed ? mark : undefined} onmove={move}
        />
      </div>
    </div>
    <div class="side panel">
      <SheetHandle />
      <div class="panel-body" bind:this={panel} {@attach sheet.gestures}>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        {#if changing === 'variation'}
          <ConfirmDialog id="use-line" title="Test these moves as a new plan?" detail="The line up to this position replaces the plan. Your game stays as it was."
            keepLabel="Keep exploring" confirmLabel="Replace and test" onkeep={() => (changing = '')} onconfirm={replacePlan} />
        {:else if changing}
          <ConfirmDialog id="change-plan" title="Change your plan from here?" detail="This replaces the remaining moves in the plan."
            keepLabel="Keep the plan" confirmLabel="Change the plan" onkeep={() => (changing = '')} onconfirm={() => compose(changing)} />
        {:else if pending}
          <p role="status">{pending}</p>
          <p>Wait for the check to finish before moving a piece.</p>
          <button type="button" class="secondary" onclick={edit}>Cancel</button>
        {:else if !result}
          <div aria-live="polite">
            {#if guided}
              <h2>Can White really win the queen?</h2>
              <p>White sees a way to take the queen for a bishop and a knight. Can Black do better?</p>
            {:else if !plan.moves.length}
              <h2>Play your move as {currentSide}.</h2>
              <p>Then play the reply you want to test. Keep going for up to three moves each. The Engine waits until you’re ready.</p>
            {:else if !plan.atEnd}
              <h2>Change the next move?</h2>
              <p>Move a piece for {currentSide}, or test the whole line.</p>
            {:else if blocked}
              <h2>{blocked}</h2>
            {:else}
              <h2>{currentSide === SIDE_NAMES[side] ? 'What will you do then?' : `How might ${currentSide} reply?`}</h2>
              <p>Play the next move on the board or test the plan now.</p>
            {/if}
          </div>
          {#if plan.moves.length}
            <div class="actions">
              {#if guided && !plan.atEnd}
                <button type="button" onclick={() => step('next')} aria-label="See the next move">Next move <span aria-hidden="true">→</span></button>
                <button type="button" class="secondary" onclick={run}>Test now</button>
              {:else}
                <button type="button" onclick={run}>Test the plan</button>
                <button type="button" class="secondary" onclick={() => { guided = false; plan.takeBack(); focusBoard(); }}>Undo last move</button>
              {/if}
            </div>
            {#if !guided}{@render moves(plan, 0, 'Your plan')}{/if}
          {/if}
        {:else if !revealed && challenge}
          {#if plan.cursor !== split}
            <button type="button" onclick={() => go(plan, split)}>Back to the decision</button>
          {:else}
            <div aria-live="polite">
              <h2>Play as {asker}.</h2>
              {#if defending}
                <p>Suppose White played Nf3 and Black played a6 before the same exchanges. The bishop checks again. Can White keep the queen?</p>
              {:else if challenge.kind === 'further'}
                <p>Your plan stops here. What would you play against it?</p>
              {:else}
                <p>Can you improve on the {challenge.kind === 'repair' ? 'move' : 'reply'} in the plan? Make your choice on the board.</p>
              {/if}
            </div>
            <button type="button" class="secondary" onclick={() => tryReply()}>Show the Engine’s move</button>
          {/if}
          {@render moves(plan, 0, 'Plan')}
        {:else if variation.active}
          <h2>Your own line</h2>
          <p role="status">{triedIdea?.note || boardNote(here, path) || `${currentSide} to move.`}</p>
          {#if triedIdea?.reply}
            {@const reply = triedIdea.reply}
            <button type="button" onclick={() => move(reply.uci)}>Play {reply.san} as {currentSide}</button>
          {/if}
          {#if variation.line.cursor && path.length <= MAX_PLAN}
            <button type="button" class:secondary={!!triedIdea?.reply} onclick={() => (changing = 'variation')}>Test this line</button>
          {:else if path.length > MAX_PLAN}
            <p class="muted">There are {path.length} moves from the start of the plan. {prefix.length >= MAX_PLAN ? 'Go back to the plan and branch earlier to test another line.' : 'Step back to six moves or fewer to test this line.'}</p>
          {/if}
          {#if prefix.length}{@render moves(active, 0, 'Lead-up', prefix.length)}{/if}
          {@render moves(variation.line, 0, 'Moves')}
          {#if variation.shownGrade}<div><GradeBadge grade={variation.shownGrade.grade} /></div>{/if}
        {:else if first}
          <div aria-live="polite">
            {#if onGuess && guess && !over}
              <h2>Your try as {asker}, {guess.san} <GradeBadge grade={guess.grade} /></h2>
            {:else}
              <h2>{title}</h2>
            {/if}
            <p>{note}</p>
            {#if atChoice && !over && idea?.blocked}<p>{idea.blocked}</p>{/if}
          </div>
          <div class="actions">
            {#if repeatCheck && active === answer && active.atEnd}
              <button type="button" onclick={tryAgain}>Try the same check in another position</button>
            {/if}
            {#if atChoice && !over && idea?.now && idea.now.uci !== active.moves[active.cursor]?.uci}
              {@const next = idea.now}
              <button type="button" class:secondary={active !== answer} onclick={() => move(next.uci)}>Try {next.san} from the plan</button>
            {/if}
            {#if triedIdea?.reply && triedIdea.reply.uci !== active.moves[active.cursor]?.uci}
              {@const reply = triedIdea.reply}
              <button type="button" class:secondary={active !== answer} onclick={() => move(reply.uci)}>Play {reply.san} as {currentSide}</button>
            {/if}
            {#if challenge && active !== answer && active.cursor > split}
              <button type="button" onclick={() => go(answer, split + 1)}>Compare with the Engine</button>
            {:else if !active.atEnd}
              <button type="button" class:secondary={active === answer && !!(atChoice ? idea?.now : triedIdea?.reply)} onclick={() => step('next')}>See the next move</button>
            {/if}
            {#if challenge && (active.cursor !== split || active !== plan)}
              <button type="button" class="secondary" onclick={() => go(plan, split)}>Where it changes</button>
            {/if}
          </div>
          {#if challenge}
            {#if before}{@render moves(plan, split, 'Plan')}{/if}
            {@render moves(answer, split, illustrative ? 'Check first' : 'Engine')}
            {#if guessed}{@render moves(attemptLine, split, 'Your try')}{/if}
            {#if split}{@render moves(plan, 0, before ? 'Lead-up' : 'Plan', split)}{/if}
          {:else}
            {@render moves(plan, 0, 'Plan')}
          {/if}
          {#if repeatCheck && (active !== answer || !active.atEnd)}
            <button type="button" class="secondary" onclick={tryAgain}>Try the same check in another position</button>
          {/if}
          <div class="summary">
            {#if conflict && note !== conflict}<p>{conflict}</p>{/if}
            {#if delay && note !== delay}<p>{delay}</p>{/if}
            {#if guess && (!onGuess || over)}<p>Your try as {asker}, {guess.san} <GradeBadge grade={guess.grade} /></p>{/if}
            <p>{SIDE_NAMES[side]}’s first move, {first.san} <GradeBadge grade={first.grade} /></p>
            {#if laterSlip}
              <p>{SIDE_NAMES[side]}’s {result.checked.indexOf(laterSlip) === 2 ? 'second' : 'third'} move, {laterSlip.san} <GradeBadge grade={laterSlip.grade} /></p>
            {/if}
            {#if split && result.checked[split] && challenge?.kind === 'reply' && guess?.uci !== before?.uci}
              <p>{asker}’s reply in the plan, {before?.san} <GradeBadge grade={result.checked[split]!.grade} /></p>
            {/if}
            {#if challenge?.kind === 'reply' && plan.moves.length > result.checked.length}
              <p>The test stopped at the weak reply. Later moves depend on getting it.</p>
            {/if}
            {#if illustrative}
              <p class="muted">The Engine recommends the check. The trade shows one legal example. The Engine can choose a different order.</p>
            {:else if challenge}
              <p class="muted">The Engine shows one possible continuation. You can try any other move on the board.</p>
            {/if}
          </div>
          <div class="actions">
            {#if isBadGrade(first.grade)}
              <button type="button" class="secondary" onclick={() => go(plan, 0)}>Try a new first move</button>
            {/if}
            <button type="button" class="secondary" onclick={edit}>Edit the plan</button>
          </div>
        {/if}
      </div>
      {#if revealed}
        <CoachPanel thread={coach} onwhy={why} placeholder={askAbout(last, narrow.on)} {steps} />
      {:else if showingExample}
        <ThumbBar {steps}>{@render moves(plan, 0, 'The idea')}</ThumbBar>
      {:else}
        <ThumbBar {steps} />
      {/if}
    </div>
  </div>
</section>

<style>
  /* There is no graph or bar below this board. Leave space beside it for
     the buttons on a small laptop and keep the Ask row out of the scroll. */
  @media (min-width: 821px) {
    .plan { --board-max: min(var(--board-cap), var(--frame-h), calc(var(--usable-width) - 28rem)); }
    .plan .side.panel > :global(.coach), .plan .side.panel > :global(.thumb-bar) { flex-shrink: 0; }
    .plan.guided .side.panel > .panel-body { padding: 1.5rem 1.25rem; gap: 1.25rem; }
    .guided h2 { font-size: 1.6rem; }
    .guided h2 + p { margin-top: 0.7rem; font-size: 1.1rem; }
  }
  h2, p { margin: 0; }
  h2 { font-size: 1.16rem; }
  h2 + p { margin-top: 0.35rem; }
  .actions, .run { display: flex; flex-wrap: wrap; align-items: center; gap: 0.38rem; }
  .actions button { flex: 1 0 auto; }
  .guided .actions { gap: 0.6rem; }
  .guided .actions button { flex: 1 1 0; min-height: var(--tap); border-radius: 0.85rem; }
  .guided .actions span { margin-left: 0.35rem; }
  .run strong { min-width: 4.2rem; }
  .run button { min-width: var(--tap); padding: 0.4rem; font-weight: 600; }
  .run button[aria-current] { border-color: var(--accent); color: var(--accent); box-shadow: inset 0 0 0 1px; }
  .run.example { gap: 0; flex-wrap: nowrap; }
  .run.example button {
    min-height: var(--tap); padding: 0 0.3rem; border: 0;
    color: var(--text); font-size: 0.93rem; border-radius: 0.5rem;
  }
  .run.example button:hover { background: var(--inset); }
  .run.example button[aria-current] {
    color: var(--primary-text); background: var(--primary); box-shadow: none;
  }
  .short { display: none; }
  .target { color: var(--accent); box-shadow: inset 0 -3px var(--accent); }
  .mine { text-decoration: underline; text-underline-offset: 0.3em; }
  .summary { display: grid; justify-items: start; gap: 0.5rem; border-top: var(--hair) solid var(--line); padding-top: 0.75rem; }
  .summary p { font-size: 0.92em; }
  @media (max-width: 820px) {
    .plan .frame-head { padding-left: 0.25rem; }
    .plan .frame-head h1 { flex: none; font-size: 1.1rem; }
    .plan .frame-head > .head-line { font-size: 0.875rem; }
    .plan .frame-tools .return {
      font-size: 0.93rem; color: var(--accent); padding-inline: 0.3rem; border: 0;
    }
    .return:hover { text-decoration: underline; text-underline-offset: 0.2em; }
    .plan .board-layout > .side.panel { --panel-pad: 1rem; box-shadow: none; border-radius: 0; }
    .plan.guided .side.panel > .panel-body { padding-top: 0.25rem; gap: 0.65rem; }
    .guided h2 { font-size: 1.25rem; letter-spacing: -0.045em; }
    .guided h2 + p { margin-top: 0.47rem; font-size: 1rem; line-height: 1.28; }
    .guided .actions button { font-size: 0.93rem; }
    .actions button { padding-inline: 0.6rem; }
    .wide { display: none; }
    .short { display: inline; }
    .run { gap: 0.25rem; }
    .run button { padding-inline: 0.3rem; }
    .panel-body { gap: 0.55rem; }
    .actions button { flex: 1 1 0; line-height: 1.2; }
    .plan { --phone-reserve: 22.75rem; }
    .plan.guided { --phone-reserve: 19.75rem; }
  }
  @media (min-height: 740px) and (max-width: 820px) and (max-aspect-ratio: 1/2) {
    .plan.guided .side.panel > .panel-body { padding: 1rem 1.25rem; gap: 1.25rem; }
    .guided h2 { font-size: min(5.8vw, 1.45rem); }
    .guided h2 + p { font-size: 1.075rem; line-height: 1.4; margin-top: 0.8rem; }
    .guided .actions button { min-height: 3rem; font-size: 1rem; }
  }
  @media (max-width: 360px) {
    .plan .frame-head { gap: 0.3rem; }
    .plan .frame-head > .head-line { font-size: 0.8rem; }
    .plan .frame-tools > button { padding-inline: 0.25rem; }
  }
  @media (max-width: 360px), (max-height: 589px) {
    .guided h2 { font-size: 1.15rem; }
    .guided h2 + p { font-size: 0.925rem; margin-top: 0.35rem; }
    .plan.guided .side.panel > .panel-body { gap: 0.5rem; }
    .run.example button { font-size: 0.875rem; padding-inline: 0.15rem; }
  }
  @media (min-width: 540px) and (max-width: 820px) and (max-height: 559px) {
    .plan .board-layout {
      --height: calc(var(--usable-height) - var(--app-head) - 3.35rem);
      --board-max: min(42vw, var(--height), calc(var(--usable-width) - 20.5rem));
      height: var(--height); grid-template-columns: var(--board-max) minmax(0, 1fr); align-items: stretch;
    }
    .plan .board-col { margin: 0; border-bottom: 0; }
    .plan .board-layout > .side.panel { --panel-pad: 0.7rem; gap: 0; padding-top: 0; min-height: 0; }
    .plan .side.panel > .panel-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding-block: 0.125rem; gap: 0.25rem; }
    .plan:not(.guided) h2 + p { margin-top: 0.15rem; line-height: 1.25; }
    .run strong { min-width: 3rem; }
    .plan .side.panel > :global(.coach) { flex-shrink: 0; margin-inline: 0; box-shadow: none; max-height: 70%; overflow-y: auto; }
    .plan .side.panel > :global(.thumb-bar) { flex: none; }
  }
  @media (min-width: 821px) and (max-height: 559px) {
    .plan .side.panel > .panel-body, .plan.guided .side.panel > .panel-body { padding-block: 0.35rem; gap: 0.35rem; }
    .plan:not(.guided) h2 + p { margin-top: 0.15rem; line-height: 1.25; }
  }
</style>
