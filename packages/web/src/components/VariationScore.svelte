<script lang="ts">
  // Align the played line and the temporary one by half-move. The shared cell is the last
  // move they have in common. Once it leaves the window, the two tracks run in parallel.
  import { moveLabel, outcomeOfLine, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import { moveCaption, replyCaption } from '../lib/review-score.ts';
  import { ending } from '../lib/plan.ts';
  import StudyIcon from './StudyIcon.svelte';
  import ReviewNote from './ReviewNote.svelte';

  let { game, from, moves, cursor, fen, rest, compact, noteOpen, ontoggle, best, ongoto, onplay, onback, onask, canAsk }: {
    game: readonly PlayedMove[];
    from: number;
    moves: readonly PlayedMove[];
    cursor: number;
    fen: string;
    rest: readonly PlayedMove[];
    compact: boolean;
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
  const shared = $derived(game[from - 1]);
  const side = $derived(SIDE_NAMES[turnOf(fen)]);
  const result = $derived(ending(outcomeOfLine(game[0]?.fenBefore ?? moves[0]?.fenBefore ?? fen,
    [...game.slice(0, from), ...moves.slice(0, cursor)])));
  const title = $derived(last ? moveLabel(last.fenBefore, last.san) : 'Start of your line');
  const caption = $derived(result || (next ? moveCaption(next) : cursor === 0 ? 'Back where the lines split.' : 'Your move is on the board.'));
</script>

{#snippet continuation()}
  {#if next}
    <div class="saved">
      <strong>Engine line</strong>
      <p>
        {#each rest as move, i (i)}
          <span>{i === 0 || turnOf(move.fenBefore) === 'white' ? moveLabel(move.fenBefore, move.san) : move.san}</span>
        {/each}
      </p>
    </div>
  {/if}
{/snippet}

{#snippet hint()}
  <p class="hint">{result ? 'Step back to try a different move.' : 'Move a piece to try a different continuation.'} Back to game takes you to the position you left.</p>
{/snippet}

<section aria-label="Compare your line with the game" class="branch" class:compact class:reading-note={noteOpen}>
  <h2>Your line <span>{result ? 'Game over' : side + ' to move'}</span></h2>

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
        <div class="column" class:shared={step === 0}>
          <div class="number">{at ? moveLabel(at.fenBefore, '') : ''}</div>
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
      {@render continuation()}
      {@render hint()}
    </div>
  {/if}

  <div class="actions">
    <button type="button" class="secondary" aria-label="Back to the game" aria-keyshortcuts="Escape" onclick={onback}>Back to game</button>
    {#if next}
      <button type="button" onclick={() => onplay(next.uci)}><span>Play <span class="san">{turnOf(fen) === 'black' ? '…' : ''}{next.san}</span></span><StudyIcon name="arrow" /></button>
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
    background: var(--branch); color: var(--branch-text); margin: 0 0 0.6rem; padding: 0.4rem 0.8rem;
    text-transform: uppercase; font-size: 1rem; font-weight: 750; line-height: 1.35;
  }
  h2 span { text-transform: none; font-weight: 600; }
  h2 span::before { content: ''; display: inline-block; height: 0.275rem; width: 0.275rem; margin: 0 0.35rem; vertical-align: 0.18rem; background: currentColor; }
  .tracks {
    position: relative; display: grid; grid-template-columns: min(18%, 5.5rem) repeat(4, minmax(0, 1fr));
    border-block: 1px solid var(--text); font-size: 1rem; font-variant-numeric: tabular-nums;
  }
  .tracks::before { content: ''; position: absolute; top: var(--head); width: 100%; border-bottom: 1px solid var(--text); }
  .column, .labels {
    display: grid; grid-template-rows: var(--head) var(--step) var(--step); position: relative; align-items: stretch; text-align: center;
  }
  .labels { align-items: center; padding-left: 0.6rem; text-align: left; }
  .labels :first-child { grid-row: 2; }
  .labels :last-child { grid-row: 3; }
  .column > div, .column button { display: grid; justify-items: center; align-items: center; }
  .number { font-size: 0.925rem; font-weight: 700; }
  button { min-height: var(--tap); outline-offset: -3px; padding: 0; }
  .column button {
    position: relative; background: none; color: inherit; font-weight: 600; min-width: 0; width: 100%;
  }
  .column button:hover span { text-decoration: underline; text-underline-offset: 3px; }
  .shared button { grid-row: 2 / span 2; align-self: center; }
  .original { color: var(--muted); font-weight: 500; position: relative; }
  .suggestion { font-weight: 700; position: relative; }
  .column span {
    position: relative; z-index: 1; background: var(--bg); padding: 0.3rem; min-width: 0; max-width: 100%;
    overflow-wrap: anywhere; line-height: 1.14;
  }
  .column [aria-current] span {
    background: var(--branch-soft); border-bottom: 2px solid var(--branch); font-weight: 750;
  }
  .column:not(:nth-child(2)) :is(.original, button, .suggestion)::before {
    content: ''; position: absolute; right: 50%; width: 100%; top: 50%; border-top: 1.5px solid var(--branch);
  }
  .column:not(:nth-child(2)) .original::before { border-color: var(--line); }
  .column:not(:nth-child(2)) .suggestion::before { border-top-style: dashed; }
  .shared + .column :is(.original, button, .suggestion)::before { display: none; }
  svg { position: absolute; width: 100%; top: var(--head); height: calc(2 * var(--step)); overflow: visible; pointer-events: none; }
  path { fill: none; stroke: var(--line); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  .path { stroke: var(--branch); }
  .comment { font-size: 1.05rem; padding-block: 1.25rem; line-height: 1.5; }
  h3, p { margin: 0; }
  h3 { font-size: 1.4rem; margin-bottom: 0.55rem; }
  .saved { margin-block: 2rem; border-block: 1px solid var(--text); font-weight: 600; }
  .saved strong { display: block; border-bottom: 1px solid var(--line); font-size: 0.875rem; padding-block: 0.4rem; }
  .saved p { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; padding-block: 1rem; }
  .actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem; }
  .actions button { display: flex; align-items: center; justify-content: center; gap: 0.35rem; font-size: 1rem; font-weight: 700; }
  .actions .secondary { border-color: var(--text); }
  @media (max-width: 820px), (max-height: 559px) {
    .branch { --head: 1.25rem; }
    h2 { margin-inline: calc(-1 * var(--panel-pad)); margin-bottom: 0.5rem; font-size: 0.95rem; }
    h3, .hint, .saved { display: none; }
    .comment { font-size: 1rem; padding-block: 0.35rem; }
  }
  .short-title { display: none; }
  @container notes (max-height: 14.75rem) {
    .compact .tracks { display: none; }
    .short-title { display: block; font-size: 1.2rem; font-weight: 700; }
  }
  .compact h2 { padding-block: 0.25rem; margin-bottom: 0.25rem; }
  @container notes (max-height: 18.5rem) {
    .compact:not(.reading-note) { min-height: 100cqh; }
  }
  @container notes (min-height: 15.5rem) {
    .compact:not(.reading-note) h2 { padding-block: 0.4rem; margin-bottom: 0.5rem; }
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
    .labels { padding-left: 0.25rem; }
  }
  @container (max-width: 22rem) {
    .column span { font-size: 0.8rem; }
    .labels, .actions button, .comment { font-size: 0.875rem; }
    .actions button { gap: 0.1rem; }
  }
  @container (max-width: 16rem) {
    /* Follow the line sideways instead of wrapping a move over the next one. */
    .tracks { overflow-x: auto; grid-template-columns: repeat(5, 25%); }
    .tracks::before { width: 125%; }
    .san { display: inline-block; }
    .column span, .labels, .number { font-size: 0.75rem; }
    .labels { padding-left: 0; }
    .compact h2 { font-size: 0.8rem; padding-inline: 0.4rem; }
    .actions button { padding-inline: 0.1rem; font-size: 0.75rem; }
    .actions button :global(svg) { display: none; }
  }
  @container (max-width: 11rem) {
    .compact h2 span { display: block; }
    .compact h2 span::before { display: none; }
    .compact .tracks { display: none; }
    .short-title { display: block; font-weight: 700; }
  }
</style>
