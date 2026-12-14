<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { SIDE_NAMES, otherSide, outcomeOf, turnOf } from '@chess-coach/shared/chess';
  import Board from '../components/Board.svelte';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { Line } from '../lib/game.svelte.ts';
  import { credit, notation, openings, trialMove, witness, type Branch, type Exercise } from './positions.ts';
  import { firstResult, isFollowUp, priorHint, recordStep, suggestHint, type Answer, type Hint, type Prediction } from './practice.ts';
  import { attemptLabel, challenge, change, compare, explain, move } from './story.ts';
  import { privacy, type Notebook } from './notebook.svelte.ts';

  let { q, removed, book, hidden, onnext, onrecord, onpending }: {
    q: Exercise;
    removed: boolean;
    book: Notebook;
    hidden: boolean;
    onnext: () => void;
    onrecord: () => void;
    onpending: (id?: string) => void;
  } = $props();
  type Stage = 'forecast' | 'test' | 'explain' | 'turn' | 'second' | 'finish' | 'compare';
  let stage = $state<Stage>(untrack(() => removed ? 'compare' : 'forecast'));
  let answer = $state.raw<Answer>();
  let expanded = $state(false);
  let peek = $state(false);
  let assisted = $state(false);
  let rewind = $state(false);
  let first = $state(true);
  let step = $state(0);
  let rescue = $state(false);
  let choice = $state<Hint>();
  const hint = $derived(answer?.hint ?? choice ?? suggestHint(book.practice, Date.now()));
  let source = $state<HTMLDialogElement>();
  let consent = $state<HTMLDialogElement>();
  let note = $state<HTMLDivElement>();
  let again = $state(false);
  let notice = $state('');
  // Only this board needs the second sketch. The saved record keeps its outcome.
  let secondTry = $state<string>();
  const variation = new Line();

  const followUp = $derived(isFollowUp(book.practice, Date.now()));
  const previous = $derived(priorHint(book.practice, Date.now()));
  const branch = $derived(first ? q.first : q.second);
  const other = $derived(first ? q.second : q.first);
  const left = $derived(SIDE_NAMES[q.side]);
  const right = $derived(SIDE_NAMES[otherSide(q.side)]);
  const probing = $derived(stage === 'test' || stage === 'second');
  const hunt = $derived(stage === 'test' && answer?.predicted === 'yes');
  const mark = $derived(probing && !hunt && branch.result === 'blocked');
  const result = $derived(stage === 'finish' || stage === 'compare');
  const review = $derived(stage === 'explain' || result);
  const sketch = $derived((probing && !mark && !rewind) || stage === 'turn');
  const trial = $derived(variation.moves.length > 0);
  const askSave = $derived(result && !removed && book.mode === 'ask' && !trial);
  const track = $derived(branch.result === 'mate' ? [branch.take, branch.check]
    : branch.result === 'escape' ? [branch.take, branch.check, branch.answer] : [branch.take]);
  // There is only one position on screen. Peek and rewind change it without
  // changing which question is open. No checkmate suffix before a commitment.
  const current = $derived.by(() => {
    if (trial) return variation.lastMove!;
    if (rescue) return q.alternative!;
    if (stage === 'forecast') return peek ? branch.take : q.start;
    if (review) return step === 0 ? q.start : track[step - 1]!;
    if (stage === 'turn' || hunt || branch.result === 'blocked') return branch.take;
    return rewind ? branch.take : branch.check;
  });
  const fen = $derived(current.fenAfter);
  const verdict = $derived(review && outcomeOf(fen));
  const toMove = $derived(SIDE_NAMES[turnOf(fen)]);
  const demonstrated = $derived(answer && firstResult(q.id, answer).demonstrated);
  const caption = $derived(probing || stage === 'turn' ? trialMove(current) : notation(current));
  const arrows = $derived<BoardArrow[]>(stage === 'forecast' && !peek ?
    [{ ...move(branch.take), kind: 'idea', label: 'Consider ' + notation(branch.take) }] : []);
  const focus = $derived(change(branch, other));
  const highlights = $derived(!trial && !rescue && ((stage === 'second' && hint === 'point') ||
    (review && step > 0 && !result)) ? [focus] : []);

  const prompt = $derived.by(() => {
    if (trial) return {
      title: 'Your line',
      more: 'This is a separate line. You can play either side. Trying a move here won’t change your answer.',
    };
    if (stage === 'forecast') return {
      title: 'After this capture, can ' + right + ' give checkmate in one move?',
      more: 'Imagine the capture. Look for every check ' + right + ' could give. Can ' + left +
        ' answer each one? Choose “Show after” to see the capture first. That counts as help.',
    };
    if (stage === 'turn') return {
      title: 'Can you try the same attack from ' + right + '’s side?',
      more: 'Try ' + q.attack.slice(0, 2) + ' to ' + q.attack.slice(2) +
        ', even if you think it’s blocked. Then try to defend against it.',
    };
    if (rewind) return { title: 'Before the check', more: 'Look at the position after the capture. Go back to the check to try your answer.' };
    if (probing) {
      const question = challenge(q, branch, hunt);
      if (stage === 'second' && branch.result !== 'blocked') question.title = 'Can you escape this time? Try a move on the board.';
      return question;
    }
    if (rescue) return {
      title: notation(q.alternative!) + ' stops the immediate mate.',
      more: 'Both captures allowed mate. This is one way to prevent it. Try another reply on the board.',
    };
    if (stage === 'compare') return compare(q);
    const feedback = explain(q, branch, first ? answer : secondTry ? { predicted: 'no', attempt: secondTry } : undefined);
    if (branch.result === 'mate' && current === branch.check && feedback.title === branch.check.san + ' is checkmate.') {
      return { title: feedback.more, more: 'No move gets the king out of check. Step back to try a different continuation.' };
    }
    return feedback;
  });

  function reveal(line: Branch) {
    first = line === q.first;
    rescue = false;
    step = line.result === 'blocked' ? 1 : line.result === 'mate' ? 2 : 3;
  }

  async function show(next: Stage, details = false) {
    notice = '';
    stage = next;
    rewind = false;
    expanded = details;
    await tick();
    note?.scrollTo(0, 0);
    if (!hidden && (document.activeElement === document.body || document.activeElement?.matches(':focus-visible'))) {
      note?.querySelector<HTMLButtonElement>('.rr-sentence')?.focus({ preventScroll: true });
    }
  }

  async function commit(value: Answer) {
    if (book.busy) return false;
    if (!await book.save(recordStep(book.practice, q.id, value))) return false;
    answer = value;
    return true;
  }

  async function predict(predicted: Prediction) {
    if (stage !== 'forecast' || !await commit({ predicted, after: assisted, at: Date.now() })) return;
    if (predicted === 'unsure') return showFirst();
    onpending(q.id);
    await show('test');
  }

  function showFirst() {
    onpending();
    reveal(q.first);
    void show('explain', true);
  }

  async function respond(attempt?: string) {
    if (!answer || book.busy || hidden) return;
    if (stage === 'turn') {
      if (attempt && attempt !== q.attack) {
        again = true;
        expanded = true;
        return;
      }
      await show('second');
    } else if (stage === 'test') {
      if (await commit({ ...answer, attempt })) showFirst();
    } else if (stage === 'second') {
      const practice = !attempt ? 'shown' : attempt === witness(branch) ? 'found' : 'missed';
      if (!await commit({ ...answer, practice })) return;
      secondTry = attempt;
      reveal(q.second);
      await show('finish', true);
    }
  }

  async function tryOther() {
    if (!answer || !await commit({ ...answer, hint, hintedAt: Date.now() })) return;
    first = false;
    await show(hint === 'turn' ? 'turn' : 'second');
  }

  function explore(uci: string) {
    if (!review || book.busy) return;
    if (!trial) variation.reset(fen);
    variation.play(uci);
    expanded = false;
  }

  function disclose() {
    expanded = !expanded;
    note?.scrollTo(0, 0);
  }

  const outcome = (b: Branch) => b.result === 'mate' ? 'Mate' : b.result === 'blocked' ? 'Block' : 'Escape';
</script>

<div class="rr-study" class:rr-open={expanded || askSave} {hidden}>
  <div class="rr-game">
    <div class="rr-meta">
      <strong><i class:rr-black={turnOf(fen) === 'black'}></i>{verdict ? verdict.reason === 'checkmate' ? 'Checkmate' : 'Draw' : toMove + ' to move'}</strong>
      <button class="rr-credit" aria-label={'After ' + caption + ', position source'} onclick={() => source?.showModal()}>After {caption}</button>
    </div>
    <div class="rr-board">
      <Board {fen} bind:message={notice} orientation={stage === 'turn' ? otherSide(q.side) : q.side}
        movable={sketch || (review && !verdict) ? 'both' : 'none'}
        refusal={verdict ? 'This line is over. Choose an earlier move.' :
          rewind ? 'Go back to the check to try a move.' : 'Choose an answer below.'}
        {arrows} {highlights} lastMove={current === q.start ? undefined : move(current)}
        onpoint={mark ? respond : undefined} onsketch={sketch ? respond : undefined} onmove={explore}/>
    </div>
  </div>
  <div class="rr-text">
    <div class="rr-strip" class:rr-pair={result && !trial}>
      {#if trial}
        <span>From <b>{rescue && q.alternative ? notation(q.alternative) : step ? notation(track[step - 1]!) : notation(q.start)}</b></span>
        <span>{variation.cursor} {variation.cursor === 1 ? 'move' : 'moves'}</span>
      {:else if stage === 'forecast'}
        {#if notice}
          <strong class="rr-notice" aria-hidden="true">{notice}</strong>
        {:else}
          <span>{#if peek}With help{:else}Consider <b>{notation(branch.take)}</b>{/if}</span>
        {/if}
        <button onclick={() => { peek = !peek; assisted = true; }}>{peek ? 'Show before' : 'Show after'} <span aria-hidden="true">{peek ? '←' : '→'}</span></button>
      {:else if result}
        {#each [q.first, q.second] as line (line.take.uci)}
          <button class:rr-selected={branch === line && !rescue} aria-pressed={branch === line && !rescue}
            onclick={() => { reveal(line); void show('finish', true); }}>{notation(line.take)} → {outcome(line)}</button>
        {/each}
      {:else if stage === 'explain'}
        <span>
          {#if demonstrated}You showed why
          {:else if answer?.attempt}You tried <b>{attemptLabel(q, answer)}</b>
          {:else}After <b>{notation(branch.take)}</b>{/if}
        </span>
        <button onclick={() => { step = step ? step - 1 : track.length; }}>{step > 0 ? '← Step back' : 'See result'}</button>
      {:else}
        <span>{#if first}You said <b>{hunt ? 'Mate' : 'No mate'}</b>{:else}Instead <b>{notation(branch.take)}</b>{/if}</span>
        {#if !hunt && branch.result !== 'blocked' && stage !== 'turn'}
          <button onclick={() => rewind = !rewind}>{rewind ? 'See the check' : 'Before ' + trialMove(branch.check)}</button>
        {:else if !first}
          <span>For {right}</span>
        {:else}
          <span>{notation(branch.take)}</span>
        {/if}
      {/if}
    </div>
    <div class="rr-reading" bind:this={note}>
      {#if notice && stage !== 'forecast'}<p class="rr-notice" aria-hidden="true">{notice}</p>{/if}
      <button class="rr-sentence" onclick={disclose} aria-expanded={expanded} aria-controls="rr-help">
        <span aria-live="polite">{prompt.title}</span>
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d={expanded ? 'M3 13 10 6l7 7' : 'M3 7l7 7 7-7'} stroke="currentColor" stroke-width="1.8"/>
        </svg>
      </button>
      {#if !expanded && !trial && !review}
        <div class="rr-tall">
          <p>{stage === 'forecast'
            ? 'Choose Yes or No, then show the move you’re counting on. If you’re unsure, you can ask to see the answer.'
            : prompt.more}</p>
          <div>
            <button disabled={book.busy} onclick={onnext}>Another position <span aria-hidden="true">→</span></button>
            <button onclick={() => source?.showModal()}>Source</button>
          </div>
        </div>
      {/if}
      <div id="rr-help" hidden={!expanded}>
        {#if again && stage === 'turn'}<p>Try the same line as before. Another move might work too.</p>{/if}
        <p>{prompt.more}</p>
        {#if followUp && stage === 'forecast'}
          <p>Here’s a fresh position for an idea you tried earlier. The answer can be different.</p>
        {/if}
      </div>
      {#if stage === 'explain' && !trial}
        <button class="rr-link" onclick={() => choice = hint === 'point' ? 'turn' : 'point'}>
          {hint === 'point' ? 'Hint · Mark the square' : 'Hint · Change sides'} <span>Change</span>
        </button>
      {/if}
      {#if result && !trial}
        <div class="rr-moves" aria-label="Replay this line" role="group">
          <button aria-pressed={step === 0 && !rescue} onclick={() => { step = 0; rescue = false; }}>Start</button>
          {#each track as played, i (played.uci)}
            <button aria-pressed={step === i + 1 && !rescue}
              onclick={() => { step = i + 1; rescue = false; }}>{played.san}</button>
          {/each}
        </div>
        {#if q.alternative}
          <button class="rr-link" onclick={() => { rescue = true; expanded = true; }}>Instead of taking · {notation(q.alternative)}</button>
        {/if}
      {/if}
      {#if trial}
        <p>{variation.sansUntilCursor().join(' ')}</p>
      {/if}
      {#if expanded && !askSave}
        {#if !review}
          <button class="rr-link rr-narrow" disabled={book.busy} onclick={onnext}>Another position <span aria-hidden="true">→</span></button>
        {/if}
        {#if previous && stage === 'explain' && !trial}
          <p>{previous === 'point' ? 'We marked a square for this idea before.' : 'We switched sides for this idea before.'}
            {#if hint !== previous}Try a different view of the second capture.{/if}</p>
        {/if}
      {/if}
    </div>

    <div class="rr-actions">
      {#if trial}
        <button onclick={() => variation.takeBack()}>Take back</button>
        <button class="rr-primary" onclick={() => variation.reset()}>Back to study</button>
      {:else if stage === 'forecast'}
        <button disabled={book.busy} onclick={() => predict('yes')}>Yes</button>
        <button disabled={book.busy} onclick={() => predict('no')}>No</button>
        <button disabled={book.busy} onclick={() => predict('unsure')}>Not sure</button>
      {:else if rewind}
        <button class="rr-primary" onclick={() => rewind = false}>Back to the check</button>
      {:else if stage === 'turn'}
        <button disabled={book.busy} onclick={() => respond()}>Show the attack</button>
      {:else if probing}
        {#if !mark && !hunt}
          <button disabled={book.busy} onclick={() => respond('mate')}>{first ? 'I see mate' : 'No escape'}</button>
        {/if}
        <button disabled={book.busy} onclick={() => respond()}>Show me</button>
      {:else if stage === 'explain'}
        <button disabled={book.busy} onclick={() => { reveal(q.first); void show('compare', true); }}>Compare</button>
        <button class="rr-primary" disabled={book.busy} onclick={tryOther}>Try {q.second.take.san}</button>
      {:else if askSave}
        <button onclick={() => { book.mode = 'session'; expanded = true; }}>Just practise</button>
        <button class="rr-primary" onclick={() => consent?.showModal()}>Keep a record</button>
      {:else}
        {#if stage === 'compare'}
          <button onclick={onrecord}>Your record</button>
        {:else}
          <button onclick={() => { rescue = false; void show('compare', true); }}>Compare</button>
        {/if}
        <button class="rr-primary" disabled={book.busy} onclick={onnext}>Next position</button>
      {/if}
    </div>

    <div class="rr-foot">
      <div>
        {#if !expanded}
          <h2>{review ? 'What changed' : 'How to play'}</h2>
          <p>{prompt.more}</p>
          {#if followUp && stage === 'forecast'}<p>A fresh test of an idea you tried earlier. The answer can be different.</p>{/if}
        {/if}
      </div>
      <div>
        <button disabled={book.busy} onclick={onnext}>Another position <span aria-hidden="true">→</span></button>
        <button onclick={() => source?.showModal()}>Source</button>
      </div>
    </div>
  </div>

  <dialog class="rr-dialog" bind:this={source}>
    <h2>Position source</h2>
    <p>{credit(openings.get(q.id)!.source)}</p>
    <p>The moves up to {notation(q.start)} come from the game. The two possible captures and their consequences are positions to test. We check all legal replies for immediate mate.</p>
    <form method="dialog"><button class="rr-primary">Back to the board</button></form>
  </dialog>
  <dialog class="rr-dialog" bind:this={consent}>
    <h2>Remember these answers?</h2>
    <p>{privacy}</p>
    <p>Come back in two to 21 days. When you need another try, the next position can test the same idea. Nothing goes to the Coach.</p>
    <div class="rr-actions">
      <button disabled={book.busy} onclick={() => consent?.close()}>Cancel</button>
      <button class="rr-primary" disabled={book.busy}
        onclick={async () => { if (await book.save(book.practice, 'keep')) consent?.close(); }}>Save here</button>
    </div>
  </dialog>
</div>
