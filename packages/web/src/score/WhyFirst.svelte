<script lang="ts">
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import { moveLabel, otherSide, outcomeOfLine, playUci, SIDE_NAMES, turnOf, type PlayedMove, type Side } from '@chess-coach/shared/chess';
  import { ending } from '../lib/ending.ts';
  import FlipButton from '../components/FlipButton.svelte';
  import Board from '../components/Board.svelte';
  import Icon from './Icon.svelte';
  import { trials, answer } from './timing.ts';
  import type { WhyFirst } from './why-first.ts';

  let { proof, replies, side, onback, onplay }: {
    proof: WhyFirst; replies: string[]; side: Side; onback: () => void; onplay: (path: string[], uci?: string) => void;
  } = $props();

  let index = $state(1);
  let flipped = $state(false);
  let reveal = $state(false);
  let tried = $state<PlayedMove>();
  const rows = $derived(trials(proof, replies));
  const trial = $derived(rows[index] ?? rows[1]!);
  const last = $derived(tried ?? trial.position);
  const result = $derived(tried && outcomeOfLine(proof.history.startFen, [...proof.history.moves, ...trial.path, tried]));
  const title = $derived(proof.now.length === 3 ? `Why ${proof.now[0]?.san} first?` : 'What if I wait?');
  const miss = $derived(trial.answer && tried && tried.uci.slice(2, 4) !== trial.position.uci.slice(2, 4));

  function show(row: number): void {
    index = row;
    reveal = false;
    tried = undefined;
  }

  function carry(uci?: string): void {
    onplay([...trial.path.map((m) => m.uci), ...tried ? [tried.uci] : []], uci);
  }

  function move(uci: string): void {
    if (tried) return carry(uci);
    tried = playUci(last.fenAfter, uci);
    reveal = !!tried;
  }

  function showAnswer(): void {
    if (trial.answer) move(trial.answer.uci);
    else reveal = true;
  }
</script>

<FlipButton keysOnly onflip={() => flipped = !flipped} />
<svelte:window onkeydown={(e) => { if (!e.defaultPrevented && e.key === 'Escape' && !document.querySelector('dialog[open]')) onback(); }} />

<section class="timing" class:three={rows.length > 2} aria-label={title}>
  <header>
    <ReviewReturn {onback} />
    <h1>{title}</h1>
    <button type="button" aria-label="Flip board" onclick={() => flipped = !flipped}><Icon name="flip" /> Flip</button>
  </header>
  <div class="stage">
    <div class="position">
      <div class="turn">
        <strong>After <span aria-current={tried ? 'step' : undefined}>{moveLabel(last.fenBefore, last.san)}</span></strong>
        <span>{result ? result.winner ? 'Checkmate' : 'Draw' : SIDE_NAMES[turnOf(last.fenAfter)] + ' to play'}</span>
      </div>
      <div class="diagram">
        <Board fen={last.fenAfter} orientation={flipped ? otherSide(side) : side} movable={result ? 'none' : 'both'} refusal={ending(result)}
          lastMove={{ from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) }} label="Timing board" onmove={move} />
      </div>
    </div>
    <div class="right">
      <h2>What changes on {trial.position.uci.slice(2, 4)}?</h2>
      <p class="context">Compare playing {proof.now[0]?.san} now with waiting until after {proof.wait[0].san} and {proof.wait[1].san}{proof.replyPlayed ? ' as played in the game' : ', a possible reply'}. {rows.length > 2 ? 'The last row changes only the reply.' : ''} These are possible lines. Try a move on the board.</p>
      <div class="choices" role="group" aria-label="Compare the orders">
        {#each rows as row, i (row.order)}
          {@const moves = row.path.slice(row.setup.length)}
          <button type="button" class="choice" aria-pressed={index === i}
            aria-label={`${row.order} ${row.setup.map(p => p.san).join(' ')}, ${moves.map(p => p.san).join(' ')}`}
            onclick={() => show(i)}>
            <span>{row.order}</span>
            {#if row.setup.length}
              <span class="wait">{row.setup[0]?.san} <strong>{row.setup[1]?.san}</strong></span>
            {/if}
            <i></i>
            <b>{#each moves as m, j (j)}<span aria-current={index === i && !tried && j === moves.length - 1 ? 'step' : undefined}>{m.san}</span>{/each}</b>
          </button>
        {/each}
      </div>
      <p class="question" role="status">{result ? ending(result) : reveal ? answer(proof, trial, tried) : trial.question}</p>
      <div class="actions">
        <button type="button" class="other" onclick={() => carry()}>Play from here</button>
        {#if miss}
          <button type="button" onclick={() => show(index)}>Reset position</button>
        {:else if reveal}
          {#if index === 1}
            <button type="button" onclick={() => show(0)}>Compare first</button>
          {:else if index === 0 && rows.length > 2}
            <button type="button" onclick={() => show(2)}>Change reply</button>
          {:else}
            <button type="button" onclick={() => show(1)}>Compare {proof.wait[1].san}</button>
          {/if}
        {:else}
          <button type="button" onclick={showAnswer}>{trial.answer ? 'Show the move' : 'Show why'}</button>
        {/if}
      </div>
    </div>
  </div>
</section>

<style>
  .timing { --edge: 18px; --board-max: min(49vw, 760px, calc(var(--usable-height) - 142px)); letter-spacing: -.024em; height: var(--usable-height); }
  header, .turn, .actions, .choice { display: flex; align-items: center; justify-content: space-between; }
  header { box-shadow: inset 0 calc(-1 * var(--hair)) var(--line); padding: 0 var(--edge); height: 54px; }
  h1 { font-size: 19px; margin: 0; }
  header button, .choice { background: none; padding: 0; color: var(--text); display: flex; align-items: center; gap: 5px; min-height: 44px; font-size: 15px; }
  .stage { display: grid; grid-template-columns: var(--board-max) minmax(0, 440px); justify-content: center; gap: 4vw; padding: 20px; }
  .turn { height: 37px; font-size: 15px; }
  .turn > span { color: var(--primary-text); background: var(--primary); border-radius: 25px; font-size: 12px; padding: 3px 8px; font-weight: 600; }
  .diagram :global(.under) { position: absolute; inset: 100% 0 auto; pointer-events: none; z-index: 3; }
  .diagram :global(.under:has(.board-status.feedback)) { background: var(--panel); }
  .right { align-self: center; }
  .choices { border-top: 1px solid var(--line); }
  .choice { width: 100%; border-radius: 0; padding-inline: 7px; border-bottom: 1px solid var(--line); color: var(--muted); }
  .choice[aria-pressed=true] { color: var(--text); }
  .choice > span { font-size: 13px; white-space: nowrap; }
  .choice:hover { background: var(--inset); }
  .choice > span:first-child { width: 51px; text-align: left; }
  .choice .wait { font-weight: 500; font-size: 14px; }
  .wait strong { display: inline-block; padding: 3px 5px; margin-left: 3px; }
  .three .wait strong { text-decoration: underline 2px; text-underline-offset: 4px; }
  .choice b { display: flex; justify-content: space-between; align-items: center; font-weight: 630; width: 43%; }
  .choice b span { flex: 1; text-align: center; }
  .choice i { flex: 1; height: 1px; background: var(--line); }

  [aria-current] { padding-block: 3px; border-radius: 5px; background: var(--accent); color: var(--accent-text); }
  .turn [aria-current] { padding-inline: 5px; }
  .question { font-size: 18px; font-weight: 475; min-height: 4.4em; margin: 0; padding-block: 12px; line-height: 1.28; }
  .actions { gap: 8px; }
  .actions button { min-height: 44px; flex: 1; font-size: 15.5px; border-radius: 12px; padding: 4px; }
  .other { background: var(--inset); color: var(--text); }
  @media (min-width: 821px) {
    header { padding-inline: max(12px, (var(--usable-width) - var(--screen-max)) / 2 + 12px); }
  }
  @media (max-width: 820px) {
    .timing { --board-max: min(var(--usable-width), max(190px, calc(var(--usable-height) - 305px)), 540px); display: flex; flex-direction: column; min-height: 495px; }
    .three { --board-max: min(var(--usable-width), max(166px, calc(var(--usable-height) - 353px)), 540px); min-height: 519px; }
    header { height: 44px; padding: 0 9px 0 6px; }
    h1 { font-size: 17px; }
    header button { gap: 1px; font-weight: 530; }
    .stage { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0; gap: 0; }
    .turn { max-width: 540px; padding-inline: var(--edge); margin: 0 auto; }
    .right { display: flex; flex: 1; flex-direction: column; min-height: 220px; width: min(100%, 540px); padding: 4px 8px 6px; }
    h2, .context { display: none; }
    .question { flex: 1; min-height: 0; overflow: auto; padding: 9px; font-size: 17px; }
    .choices { border-top: 0; }
    .diagram :global(.under) { top: auto; bottom: 0; }
  }
  @media (min-width: 566px) and (max-height: 559px), (min-width: 738px) and (max-width: 979px) and (orientation: landscape) {
    .timing, .timing.three {
      display: grid; min-height: 260px; padding-inline: 10px;
      --board-max: min(calc(var(--usable-height) - 74px), 48vw, calc(var(--usable-width) - 338px));
      grid-template-columns: var(--board-max) minmax(0, 510px); grid-template-rows: 44px minmax(0, 1fr);
      column-gap: 12px; justify-content: center;
    }
    header { grid-area: 1 / 1 / 2 / -1; height: 44px; padding-inline: 0; }
    h1 { font-size: 16px; }
    header button { gap: 2px; font-size: 14px; }
    .stage { display: contents; }
    .position { grid-area: 2 / 1; align-self: center; }
    .turn { padding-inline: 0; height: 29px; }
    .right { grid-area: 2 / 2; height: 100%; display: flex; flex-direction: column; min-height: 0; padding: 0 0 3px; }
    .question { flex: 1; min-height: 0; overflow: auto; padding: 7px 2px; font-size: 15px; }
    h2, .context { display: none; }
    .diagram :global(.under) { top: auto; bottom: 0; }
    .choices { border-top: 0; }
    @media (max-width: 730px) {
      .choice { padding: 0; gap: 3px; }
      .choice .wait, .choice b { font-size: 12px; }
    }
  }
  @media (max-width: 380px) {
    .choice { padding: 0; gap: 3px; font-size: 12px; }
    .choice > span:first-child { width: 47px; font-size: 12px; }
    .choice .wait strong { margin-left: 0; }
    .choice .wait, .choice b { font-size: 12px; gap: 1px; }
    .question { font-size: 15px; }
    .actions button { font-size: 14px; }
  }
  /* With large text the page scrolls, as the Review does. */
  :global(html.page-scrolls) .timing {
    height: auto; min-height: var(--usable-height); --board-max: min(var(--usable-width), 500px, calc(var(--usable-height) - 1rem));
    header { height: auto; min-height: 44px; flex-wrap: wrap; gap: 0 8px; }
    .turn { height: auto; min-height: 37px; padding-block: 4px; gap: 8px; }
    .choice { flex-wrap: wrap; gap: 0 12px; padding: 8px; }
    .choice > span:first-child { width: auto; }
    .choice b { width: auto; gap: 12px; margin-left: auto; }
    .choice i { display: none; }
    .question { overflow: visible; }
    .actions { flex-wrap: wrap; }
    .actions button { min-width: min-content; padding-inline: 10px; white-space: nowrap; }
  }
</style>
