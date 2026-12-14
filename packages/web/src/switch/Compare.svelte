<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { INITIAL_FEN, otherSide, outcomeOfLine, playUci, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import Board from '../components/Board.svelte';
  import type { BoardArrow } from '../lib/arrows.ts';
  import { Line } from '../lib/game.svelte.ts';
  import type { Decision } from './cards.ts';
  import { choices, explain, notation, score, title } from './comparison.ts';
  import SwitchHeader from './SwitchHeader.svelte';

  let { decision, personal, back }: { decision: Decision; personal: boolean; back: () => void } = $props();
  const pair = $derived(choices(decision));
  const opponent = $derived(otherSide(decision.side));
  let flipped = $state(false);
  const orientation = $derived(flipped ? opponent : decision.side);
  let reply = $state.raw(untrack(() => decision.changed.reply));
  const line = untrack(() => new Line(reply.fenAfter));
  let resets = $state(0);
  let expanded = $state(false);
  let unavailable = $state('');
  let reading = $state<HTMLDivElement>();
  let record = $state<HTMLDivElement>();

  const first = $derived(line.moves[0]);
  const position = $derived(first && explain(decision, reply, first.uci));
  const moves = $derived([...decision.prefix, reply, ...line.moves]);
  const outcome = $derived(outcomeOfLine(INITIAL_FEN, moves));
  const turn = $derived(outcome ? (outcome.winner ? 'Checkmate' : 'Draw') : SIDE_NAMES[turnOf(line.fen)] + ' to move');
  const last = $derived(line.lastMove ?? reply);
  const atPlan = $derived(line.cursor === 1);
  const example = $derived(position && line.moves.slice(1).every((m, i) => m.uci === position!.line[i]?.uci));
  const next = $derived(example && !outcome ? position?.line[line.cursor - 1] : undefined);
  const block = $derived(atPlan && position?.blocked);
  const arrows = $derived<BoardArrow[]>(next && atPlan && position?.kind === 'counter' ? [{
    kind: 'reply', label: SIDE_NAMES[opponent] + ' can play ' + next.san, from: next.uci.slice(0, 2), to: next.uci.slice(2, 4),
  }] : []);
  const alternative = $derived(pair.replies.find(r => r.uci !== reply.uci)!);
  const stays = $derived(first && playUci(alternative.fenAfter, first.uci));
  // A game can bring us to either direction of a pair. Keep its move in the
  // question, without choosing a plan on the board or showing the continuation.
  const habit = $derived(reply.uci === decision.changed.reply.uci ? decision.changed.habit : decision.usual.habit);
  const question = $derived(personal ? `What if you play ${habit.san} after ${notation(reply)}?`
    : decision.key === 'italian-f6' ? 'Can your knight jump to g5?' : decision.question);
  const headline = $derived(!position ? unavailable || question : atPlan ? position.headline
    : outcome?.winner ? SIDE_NAMES[outcome.winner] + ' wins by checkmate.' : outcome ? 'Draw.'
      : (example ? 'Example' : 'Your line') + ' · ' + notation(last));
  const reason = $derived(!position ? 'Play on the board or tap a move.'
    : atPlan ? position.reason : !example ? 'Play either side, or go back and try a different move.'
      : !next && position.finish ? position.finish : next ? 'Follow one possible line, or try a reply of your own.'
        : 'End of the example. Change the earlier reply to compare the positions.');
  // Keep a complete thought beside the full board. The rest opens with the description.
  const summary = $derived(reason.slice(0, reason.indexOf('. ') + 1 || reason.length));
  const more = $derived(atPlan && position?.kind === 'shared' && decision.key === 'italian-f6'
    ? 'Trace the diagonal from c1 through d2. The pawn has just left d2. On both boards the bishop can come out.'
    : decision.key === 'italian-f6' && (first ?? habit).uci === 'c2c3'
    ? 'Look at d4 and e4. Which pieces attack or defend those squares?'
    : decision.cue);

  async function revealMoves() {
    await tick();
    if (record) record.scrollLeft = record.scrollWidth;
  }

  function flip() {
    flipped = !flipped;
    void revealMoves();
  }

  function reveal() {
    if (reading) reading.scrollTop = 0;
    void revealMoves();
  }

  function update() {
    expanded = false;
    unavailable = '';
    reveal();
  }

  function reset() {
    update();
    // Even when the FEN stays the same, clear any picked-up piece or refusal on the board.
    resets++;
    reply = decision.changed.reply;
    line.reset(reply.fenAfter);
  }

  function changeReply(move: PlayedMove) {
    if (move.uci === reply.uci) return;
    const plan = first;
    update();
    reply = move;
    line.reset(move.fenAfter);
    if (plan && !line.play(plan.uci)) unavailable = plan.san + ' isn’t legal after ' + notation(move) + '.';
  }

  function choose(uci: string) {
    if (uci === first?.uci) return;
    update();
    line.reset(reply.fenAfter);
    line.play(uci);
  }

  function play(uci: string) {
    if (!outcome && line.play(uci)) update();
  }

  function undo() {
    line.takeBack();
    update();
  }

  function toggle() {
    expanded = !expanded;
    reveal();
  }

  function icon(move: PlayedMove) {
    const role = /^[KQRBN]/.test(move.san) ? move.san[0] : 'P';
    return '/pieces/' + (turnOf(move.fenBefore) === 'white' ? 'w' : 'b') + role + '.svg';
  }
</script>

<div class="os-compare" class:expanded>
  <div class="os-top">
    <SwitchHeader {back} previous={personal ? 'Games' : 'Pairs'} title={title(decision)} label="Reset" action={reset}
      board={{ orientation, flip }} />
    <div class="os-score">
      <div class="os-moves os-code" bind:this={record} aria-label="Moves">
        <span>{score(decision.prefix)}</span>
        <strong>{decision.side === 'black' ? notation(reply) : reply.san}</strong>
        {#if first}<span class="os-ink">{score(line.moves)}</span>{/if}
      </div>
      {#if flipped}<span class="os-view">{SIDE_NAMES[orientation]} at bottom</span>{/if}
    </div>
  </div>

  <div class="os-position">
    {#key resets}
      <Board label="Opening board" fen={line.fen} {orientation}
        movable={outcome ? 'none' : 'both'} refusal={outcome ? 'Game over. Undo the last move to keep playing.' : ''}
        lastMove={{ from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) }} {arrows}
        highlights={block ? [block[1]] : []} onmove={play} />
    {/key}
    {#if block}
      <!-- The queen on d8 meets its own knight on f6. A stop bar instead of a move arrow. -->
      <svg class="os-block" class:reversed={orientation === 'black'} viewBox="0 0 800 800" aria-hidden="true">
        <path d="M381 81L516 216M500 232l32-32" stroke="white" stroke-width="11" />
        <path d="M381 81L516 216M500 232l32-32" stroke="currentColor" stroke-width="7" />
      </svg>
    {/if}
  </div>

  <div class="os-note">
    <div class="os-read" bind:this={reading}>
      <button class="os-description" aria-expanded={expanded} onclick={toggle}>
        <span aria-live="polite"><strong>{headline}</strong><span>{expanded ? reason : summary}</span></span>
        <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
          <path d={expanded ? 'M1 9L7 3l6 6' : 'M1 3l6 6 6-6'} fill="none" stroke="currentColor" stroke-width="1.8"/>
        </svg>
      </button>
      {#if expanded}
        <p>{more}</p>
        {#if position?.line.length}
          <p>One example<br/><strong>{score([position.move, ...position.line])}</strong></p>
        {/if}
        {#if first && !stays}<p>{first.san} isn’t legal after {notation(alternative)}. Switch replies to try another move.</p>{/if}
      {/if}
    </div>
    <div class="os-tools">
      {#if next}
        <button class="os-link" onclick={() => play(next!.uci)}>Play {notation(next)} <span aria-hidden="true">→</span></button>
      {:else if first && stays && atPlan}
        <button class="os-link" onclick={() => changeReply(alternative)}>Try {notation(alternative)} <span aria-hidden="true">→</span></button>
      {:else if !first}
        <button class="os-link" aria-expanded={expanded} onclick={toggle}>{expanded ? 'Less' : 'What to look for'}</button>
      {/if}
      {#if first}<button onclick={undo}>Undo</button>{/if}
      <span role="status">{turn}</span>
    </div>
  </div>
  <div class="os-matrix">
    <div class="os-choices" role="group" aria-label={SIDE_NAMES[opponent] + '’s reply'}>
      <b>{SIDE_NAMES[opponent]}</b>
      {#each pair.replies as option (option.uci)}
        <button aria-pressed={option.uci === reply.uci} onclick={() => changeReply(option)}>
          <img src={icon(option)} alt="" />{notation(option)}
        </button>
      {/each}
    </div>
    <div class="os-choices" class:three={pair.plans.length === 3} role="group" aria-label="Your move">
      <b>{SIDE_NAMES[decision.side]}</b>
      {#each pair.plans as plan (plan.uci)}
        {@const option = playUci(reply.fenAfter, plan.uci)}
        <button aria-pressed={plan.uci === first?.uci} disabled={!option} onclick={() => choose(plan.uci)}>
          <img src={icon(plan)} alt="" />{notation(option ?? plan)}
        </button>
      {/each}
    </div>
  </div>
</div>
