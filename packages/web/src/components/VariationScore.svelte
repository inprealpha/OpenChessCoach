<script lang="ts">
  // Align the played line and the temporary one by half-move. The shared cell is the last
  // move they have in common. Once it leaves the window, the two tracks run in parallel.
  import type { Snippet } from 'svelte';
  import { moveLabel, outcomeOfLine, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import { moveCaption, recaptureQuestion, replyCaption } from '../lib/review-score.ts';
  import { ending } from '../lib/plan.ts';
  import StudyIcon from './StudyIcon.svelte';
  import ReviewNote from './ReviewNote.svelte';

  let { game, from, moves, cursor, fen, rest, compact, heading, noteOpen, ontoggle, best, ongoto, onplay, onback, onask, canAsk }: {
    game: readonly PlayedMove[];
    from: number;
    moves: readonly PlayedMove[];
    cursor: number;
    fen: string;
    rest: readonly PlayedMove[];
    compact: boolean;
    heading?: Snippet;
    noteOpen: boolean;
    ontoggle: () => void;
    best: boolean;
    ongoto: (cursor: number) => void;
    onplay: (uci: string) => void;
    onback: (event: MouseEvent) => void;
    onask: () => void;
    canAsk: boolean;
  } = $props();
  const first = $derived(Math.max(0, cursor - 2));
  const columns = $derived([first, first + 1, first + 2, first + 3]);
  const last = $derived(moves[cursor - 1]);
  const next = $derived(rest[0]);
  const question = $derived(next && recaptureQuestion(next, rest[1]));
  const shared = $derived(game[from - 1]);
  const side = $derived(SIDE_NAMES[turnOf(fen)]);
  const result = $derived(ending(outcomeOfLine(game[0]?.fenBefore ?? moves[0]?.fenBefore ?? fen,
    [...game.slice(0, from), ...moves.slice(0, cursor)])));
  const title = $derived(last ? moveLabel(last.fenBefore, last.san) : 'Start of your line');
  const caption = $derived(result || (next ? moveCaption(next) : cursor === 0 ? 'Back where the lines split.' : 'Your move is on the board.'));
</script>

{#snippet engineMoves()}
  <p>
    {#each rest as move, i (i)}
      <span>{i === 0 || turnOf(move.fenBefore) === 'white' ? moveLabel(move.fenBefore, move.san) : move.san}</span>
    {/each}
  </p>
{/snippet}

{#snippet continuation()}
  {#if compact}
    <div class="saved"><strong>Saved Engine line</strong>{@render engineMoves()}</div>
  {:else}
    <details class="saved">
      <summary>Saved Engine line <span>{rest.length} {rest.length === 1 ? 'move' : 'moves'}</span></summary>
      {@render engineMoves()}
    </details>
  {/if}
{/snippet}

{#snippet hint()}
  <p class="hint">{result ? 'Step back to try a different move.' : 'Move a piece to try a different continuation.'}</p>
{/snippet}

<section aria-label="Compare your line with the game" class="branch" class:compact class:reading-note={noteOpen}>
  <h2 class:trial={!!heading}>
    {#if heading}{@render heading()}{:else}Your line{/if}
    <span class:turn={!result} class:white={side === 'White'}>{result ? 'Game over' : side + ' to move'}</span>
  </h2>

  {#if !noteOpen}
    <p class="short-title">{title}</p>
    <div class="tracks">
      <div class="labels">
        <strong>Game</strong>
        <strong>Yours</strong>
      </div>
      {#each columns as step (step)}
        {@const original = game[from + step - 1]}
        {@const own = moves[step - 1]}
        {@const suggestion = !own && step === cursor + 1 ? next : undefined}
        {@const at = original ?? own ?? suggestion}
        <div class="column" class:shared={step === 0}
          class:long={Math.max(original?.san.length ?? 0, own?.san.length ?? 0, suggestion?.san.length ?? 0) > 6}>
          <div class="number" class:current={cursor === step}>{at ? moveLabel(at.fenBefore, '') : ''}</div>
          {#if step === 0}
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d="M50 50 H95 L110 25 H150" />
              <path class="path" d="M50 50 H95 L110 75 H150" />
            </svg>
            <button type="button" aria-current={cursor === 0 ? 'step' : undefined}
              aria-label={shared ? `Return to the fork after ${moveLabel(shared.fenBefore, shared.san)}` : 'Return to the starting position'}
              onclick={() => ongoto(0)}><span>{shared?.san ?? 'Start'}</span></button>
          {:else}
            <div class="original"><span>{original?.san ?? '—'}</span></div>
            {#if own}
              <button type="button" aria-current={cursor === step ? 'step' : undefined}
                aria-label={`See your line after ${moveLabel(own.fenBefore, own.san)}`}
                onclick={() => ongoto(step)}><span>{own.san}</span></button>
            {:else if suggestion}
              <div class="suggestion" title="Next in the saved Engine line"><span>{suggestion.san}</span></div>
            {:else}
              <div class="empty"><span>{step === cursor + 1 || step === cursor + 2 && next ? '…' : ''}</span></div>
            {/if}
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  {#if compact}
    {#if !noteOpen && next}
      {@render continuation()}
    {/if}
    <ReviewNote {caption} {title} grade={cursor === 1 && best ? 'Best' : undefined} open={noteOpen} {ontoggle}>
      {#if next}
        {replyCaption(next, rest[1])}
        {@render continuation()}
      {:else}
        <p>{caption}</p>
        {@render hint()}
      {/if}
    </ReviewNote>
  {:else}
    <div class="comment">
      {#if last}<h3>{title}</h3>{/if}
      <p>{caption}</p>
      {#if question}<p>{question}</p>{:else}{@render hint()}{/if}
      {#if next}{@render continuation()}{/if}
    </div>
  {/if}

  <div class="actions">
    <button type="button" class="secondary" aria-label="Back to the game" aria-keyshortcuts="Escape" onclick={onback}>Back to game</button>
    {#if next}
      <button type="button" class:long={next.san.length > 6} onclick={() => onplay(next.uci)}><span>Play <span class="san">{turnOf(fen) === 'black' ? '…' : ''}{next.san}</span></span><StudyIcon name="arrow" /></button>
    {:else if moves[cursor]}
      <button type="button" onclick={() => ongoto(cursor + 1)}>Next in line <StudyIcon name="arrow" /></button>
    {:else}
      <button type="button" disabled={!canAsk} onclick={onask}>Ask why</button>
    {/if}
  </div>
</section>

<style>
  .branch { --head: 1.9rem; --step: var(--tap); margin-bottom: 0.6rem; }
  h2 {
    display: flex; align-items: center; gap: 0.55rem; border-top: 1px solid var(--text);
    margin: 0; padding: 0.65rem 0.375rem; line-height: 1.2;
    font-weight: 750; font-size: 1.125rem; letter-spacing: -0.025em;
  }
  h2::before { content: ''; flex: none; width: 3px; height: 1.05em; background: currentColor; }
  h2 span { display: flex; align-items: center; gap: 0.4rem; margin-left: auto; font-size: 0.875rem; font-weight: 525; letter-spacing: -0.01em; }
  h2 .turn::before {
    content: ''; flex: none; width: 0.7em; height: 0.7em; background: #171915;
    border-radius: 50%; border: 1px solid var(--text);
  }
  h2 .white::before { background: #fafaf6; border-color: var(--muted); }
  .tracks {
    isolation: isolate; position: relative; display: grid; grid-template-columns: min(18%, 5.5rem) repeat(4, minmax(0, 1fr));
    border-top: var(--hair) solid var(--line); border-bottom: 1px solid var(--text); font-size: 1rem; font-variant-numeric: tabular-nums;
  }
  .tracks::before { content: ''; pointer-events: none; position: absolute; top: var(--head); width: 100%; border-bottom: var(--hair) solid var(--line); }
  .column, .labels {
    display: grid; grid-template-rows: var(--head) var(--step) var(--step); position: relative; align-items: stretch; text-align: center;
  }
  .labels { align-items: center; padding-left: 0.375rem; text-align: left; font-size: 0.925rem; }
  .labels :first-child { grid-row: 2; color: var(--muted); }
  .labels :last-child { grid-row: 3; }
  .column > div, .column button { display: grid; justify-items: center; align-items: center; }
  .number { font-size: 0.825rem; font-weight: 600; color: var(--muted); }
  .number.current { font-weight: 750; color: var(--text); }
  button { min-height: var(--tap); outline-offset: -3px; padding: 0; }
  .column button {
    position: relative; background: none; color: inherit; font-weight: 600; min-width: 0; width: 100%;
  }
  .column button:hover { filter: none; }
  .column button:hover span { text-decoration: underline; text-underline-offset: 3px; }
  .shared button { grid-row: 2 / span 2; align-self: center; }
  .original { color: var(--muted); font-weight: 500; position: relative; }
  .suggestion { font-weight: 700; position: relative; }
  .column span {
    position: relative; z-index: 1; background: var(--bg); padding: 0.3rem; min-width: 0; max-width: 100%;
    overflow-wrap: anywhere; line-height: 1.14;
  }
  .column [aria-current] span {
    background: var(--text); color: var(--bg); font-weight: 750; border-radius: 2px;
    min-width: min(3.25rem, 100%); padding-block: 0.4rem;
  }
  .column:not(:nth-child(2)) :is(.original, button, .suggestion)::before {
    content: ''; position: absolute; pointer-events: none; right: 50%; width: 100%; top: 50%; border-top: 1.5px solid currentColor;
  }
  .column:not(:nth-child(2)) .original::before { border-color: var(--line); }
  .column:not(:nth-child(2)) .suggestion::before { border-top-style: dashed; }
  .shared + .column :is(.original, button, .suggestion)::before { display: none; }
  svg { position: absolute; width: 100%; top: var(--head); height: calc(2 * var(--step)); overflow: visible; pointer-events: none; }
  path { fill: none; stroke: var(--line); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .path { stroke: currentColor; }
  .comment { font-size: 1.05rem; padding-block: 1.25rem; line-height: 1.5; }
  h3, p { margin: 0; }
  h3 { font-size: 1.4rem; margin-bottom: 0.55rem; }
  .saved { margin-block: 2rem; border-block: 1px solid var(--text); font-weight: 600; }
  .saved strong { display: block; border-bottom: 1px solid var(--line); font-size: 0.875rem; padding-block: 0.4rem; }
  .saved p { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; padding-block: 1rem; }
  .actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.625rem; }
  .actions button { display: flex; align-items: center; justify-content: center; gap: 0.35rem; font-size: 1rem; font-weight: 700; }
  .actions .secondary { border-color: color-mix(in srgb, var(--text) 80%, var(--bg)); font-weight: 650; }
  @media (min-width: 821px) and (min-height: 560px) {
    /* A long Coach reply can take half the panel. Keep the way out above it. */
    .actions { position: sticky; bottom: 0; background: var(--bg); padding-block: 0.4rem; }
    .comment { padding-block: 0.8rem; }
    .saved { margin-block: 1rem 0; border-color: var(--line); }
    summary { cursor: pointer; font-size: 0.925rem; line-height: var(--tap); font-weight: 650; }
    summary span { float: right; color: var(--muted); font-size: 0.875rem; font-weight: 500; }
    .saved p { padding-top: 0; }
  }
  @media (max-width: 820px), (max-height: 559px) {
    .branch { --head: 1.25rem; }
    h2 { font-size: 1rem; }
    h3, .hint, .saved { display: none; }
    .comment { font-size: 1rem; padding-block: 0.35rem; }
  }
  .short-title { display: none; }
  @container notes (max-height: 14.75rem) {
    .compact .tracks { display: none; }
    .short-title { display: block; font-size: 1.2rem; font-weight: 700; }
  }
  .compact h2 { min-height: min(2.25rem, var(--tap)); padding-block: 0.25rem; }
  .compact h2.trial { padding-block: 0; }
  h2.trial::before { height: 1.5rem; }
  @container score-sheet (min-height: 20rem) {
    .compact h2 { min-height: var(--tap); }
    .compact .tracks { --head: 1.75rem; --step: 3rem; }
    .compact > .saved {
      display: block; border-top: 0; border-bottom: var(--hair) solid var(--line);
      min-height: 3.375rem; margin: 0; padding: 0.4rem 0.375rem;
    }
    .compact > .saved strong { border: 0; padding: 0; font-size: 0.8125rem; font-weight: 550; color: var(--muted); }
    .compact > .saved p { padding: 0.2rem 0 0; gap: 0.2rem 0.85rem; font-size: 0.925rem; font-weight: 550; }
  }
  @container short-phone (min-width: 19rem) {
    .compact h2 { min-height: 1.5rem; padding-block: 0; font-size: 0.925rem; }
    h2.trial::before { height: 1.05em; }
    .compact .tracks { --head: 0px; --step: 1.6875rem; }
    .compact .tracks::before, .compact .number { visibility: hidden; }
    /* Only the lower track is interactive. Its targets extend into the
       unplayed gap above the labels, never into the caption below. */
    .column:not(.shared) button { align-self: end; }
    .column:not(.shared) button span { transform: translateY(calc((var(--tap) - var(--step)) / 2)); }
    .compact .column:not(.shared) button::before { top: calc(100% - var(--step) / 2); }
    .column [aria-current] span { padding-block: 0.17rem; }
  }
  @container notes (max-height: 18.5rem) {
    .compact:not(.reading-note) { min-height: 100cqh; }
  }
  @container notes (min-height: 15.5rem) {
    .compact:not(.reading-note) h2 { padding-block: 0.55rem; }
    .compact:not(.reading-note) .actions { padding-top: 0.25rem; }
  }
  .reading-note { display: flex; flex-direction: column; height: 100cqh; padding-bottom: 0.35rem; margin-bottom: 0; }
  .reading-note h2 { margin-bottom: 0; flex: none; }
  .reading-note .saved { display: block; margin-block: 0.8rem 0; border-color: var(--line); border-bottom: 0; }
  .reading-note .saved strong { border: 0; padding-block: 0.5rem 0.25rem; }
  .reading-note .saved p { padding-block: 0; gap: 0.25rem 0.5rem; font-weight: 500; }
  .reading-note .saved p span:first-child { font-weight: 750; }
  .reading-note .hint { display: block; margin-top: 0.8rem; }
  .reading-note .actions { flex: none; }
  @container (max-width: 25rem) {
    .column span { padding-inline: 0.125rem; font-size: 0.925rem; }
    .column.long span { font-size: min(0.825rem, 3.75cqw); }
  }
  @container (max-width: 22rem) {
    .column span { font-size: 0.8rem; }
    .labels, .actions button, .comment { font-size: 0.875rem; }
    .actions button { gap: 0.1rem; }
  }
  @container (max-width: 18rem) {
    .labels { padding-left: 0; font-size: 0.75rem; }
  }
  @container (max-width: 16rem) {
    /* Follow the line sideways instead of wrapping a move over the next one. */
    .tracks { overflow-x: auto; grid-template-columns: repeat(5, 25%); }
    .tracks::before { width: 125%; }
    .san { display: inline-block; }
    .column span, .labels, .number { font-size: 0.75rem; }
    .column [aria-current] span { min-width: 0; padding-block: 0.125rem; }
    .column.long span { font-size: min(0.75rem, 4.5cqw); }
    .actions button.long { font-size: 0.625rem; }
    .compact h2 { font-size: 0.8rem; padding: 0; gap: 0.25rem; }
    .compact h2 span { font-size: 0.75rem; gap: 0.25rem; }
    .actions button { padding-inline: 0.1rem; font-size: 0.75rem; }
    .actions button :global(svg) { display: none; }
  }
  @container (max-width: 12rem) {
    .compact h2 { flex-wrap: wrap; }
    .compact h2 .turn::before { display: none; }
    .compact .tracks { display: none; }
    /* The alternative heading already names the move at this text size. */
    h2:not(.trial) + .short-title { display: block; font-weight: 700; }
  }
  @container notes (max-height: 9rem) {
    .compact h2, .compact h2 span { font-size: 0.7rem; }
    .compact.reading-note h2 { position: absolute; width: 1px; overflow: hidden; clip-path: inset(50%); }
    .short-title { font-size: 0.85rem; line-height: 1.15; }
    .actions { gap: 0.25rem; }
    .actions button { font-size: 0.7rem; line-height: 1.15; }
    .reading-note { padding-bottom: 4px; }
  }
</style>
