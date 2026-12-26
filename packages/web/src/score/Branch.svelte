<script lang="ts">
  import { arrangeStrip } from './strip.ts';
  import { moveLabel, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { LineMove } from '@chess-coach/shared/engine-lines';
  import type { Variation } from '../lib/variation.svelte.ts';

  let { game, branch, split, next, ongoto, onnext, reveal, inspecting, oninspect }: {
    game: PlayedMove[]; branch: Variation; split: number; next?: LineMove; ongoto: (ply: number) => void; onnext: (uci: string) => void; reveal?: () => void; inspecting?: number; oninspect: (cursor: number) => void;
  } = $props();
  const from = $derived(branch.from ?? 0);
  const prior = $derived(game[from - 1]);
  const path = $derived(branch.line);
  function label(move: PlayedMove, index: number) {
    return !index || turnOf(move.fenBefore) === 'white' ? moveLabel(move.fenBefore, move.san) : move.san;
  }
  let choices = $state<HTMLElement>();
  let played = $state<HTMLElement>();
  // The move that differed might be several moves from the start. Always
  // bring it into view, even when the first two replies were identical.
  const focus = $derived(Math.max(1, Math.min(game.length - from, inspecting ?? split + 1)));
  // One tab stop for the recorded game. Use the same horizontal arrows
  // as the board even before the first Game move has been selected.
  function browse(e: KeyboardEvent, index: number) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const last = game.length - from;
    const step = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 1, End: last }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    oninspect(Math.min(last, Math.max(1, step)));
  }
  $effect(() => {
    if (played) return arrangeStrip(played, `[data-record="${focus}"]`, true);
  });
  $effect(() => {
    if (choices) return arrangeStrip(choices, path.cursor ? `[data-step="${path.cursor}"]` : '', true);
  });
</script>

<div class="fork" class:long={path.moves.length >= 4} role="group" aria-label="Game and your line">
  <span class="trunk">{prior ? moveLabel(prior.fenBefore, prior.san) : 'Start'}</span>
  <svg aria-hidden="true" viewBox="0 0 36 88" width="29" preserveAspectRatio="none" height="88">
    <path d="M7 44L23 22H36" fill="none" stroke="var(--line)" stroke-width="1.8" />
    <path d="M0 44H7L23 66H36" fill="none" stroke="var(--accent)" stroke-width="1.8" />
  </svg>
  <div class="tracks">
    <div class="game">
      <b>Game</b>
      {#if reveal && path.lastMove}
        <span class="last">{moveLabel(path.lastMove.fenBefore, path.lastMove.san)}</span>
        <button type="button" class="reveal" onclick={reveal}>Show reply</button>
      {:else}
      <div class="played" bind:this={played}>
        {#each game.slice(from) as m, i (i)}
          <button type="button" data-record={i + 1} class:difference={i === split}
            aria-current={inspecting === i + 1 ? 'step' : undefined} tabindex={i + 1 === focus ? 0 : -1}
            onkeydown={(event) => browse(event, i + 1)}
            aria-label={`In the game, ${moveLabel(m.fenBefore, m.san)}`} onclick={() => oninspect(i + 1)}>
            <span>{label(m, i)}</span>
          </button>
        {/each}
        {#if from >= game.length}<span>Game over</span>{/if}
      </div>
      {/if}
    </div>
    <div class="line">
      <b>Yours</b>
      <div class="own" bind:this={choices}>
        {#each path.moves as m, i (i)}
          <button type="button" data-step={i + 1} class:difference={i === split} data-anchor={i === split ? '' : undefined}
            aria-current={inspecting === undefined && path.cursor === i + 1 ? 'step' : undefined} class:ahead={i >= path.cursor}
            aria-label={`Your line, ${moveLabel(m.fenBefore, m.san)}`} onclick={() => ongoto(i + 1)}>
            <span>{label(m, i)}</span>
          </button>
        {/each}
        {#if reveal}<span aria-hidden="true">…</span>{/if}
        {#if next && path.atEnd}
          <button type="button" class="proposed" aria-label={`Play ${turnOf(next.fenBefore) === 'black' ? '…' : ''}${next.san}`} onclick={() => onnext(next!.uci)}><span>{next.san}</span></button>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .fork { container: branch / inline-size; display: flex; gap: 5px; align-items: center; width: 100%; min-width: 0; height: 96px; border-block: 1px solid var(--line); padding-inline: 10px; }
  .trunk { flex: none; font-size: var(--type-13); font-weight: var(--weight-strong); }
  .tracks { min-width: 0; flex: 1; }
  b { flex: 0 0 49px; font-weight: var(--weight-strong); font-size: var(--type-12); text-align: left; }
  svg { flex: none; }
  button { padding: 0; border: 0; color: var(--text); background: none; font-size: var(--type-15); white-space: nowrap; line-height: 1.15; letter-spacing: var(--space-tight); }
  button:focus-visible { outline-offset: -2px; }
  .game, .line, .own, .played { height: 44px; display: flex; align-items: center; gap: 4px; }
  .game button { color: inherit; }
  .game .last { font-size: var(--type-15); margin-inline: 5px; white-space: nowrap; }
  .game .reveal { min-height: 44px; font-size: var(--type-14); text-decoration: underline; text-underline-offset: 3px; color: var(--text); }
  .game button[aria-current] span { color: var(--primary-text); background: var(--primary); }
  .difference:not([aria-current]) { text-decoration: underline 2px; text-underline-offset: 4px; }
  .proposed { display: flex; align-items: center; gap: 6px; }
  .proposed::before { content: ''; width: 12px; border-top: 1px dashed var(--muted); }
  .proposed span, .ahead span { border: 1px dashed var(--muted); color: var(--muted); padding: 4px 7px; }
  .game { color: var(--muted); font-weight: var(--weight-medium); overflow: hidden; max-width: 100%; }
  /* Leave room for rounding the final scroll offset to whole pixels. */
  .own, .played { min-width: 0; padding-inline-end: 2px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; position: relative; }
  .own button span, .played button span { display: block; padding: 5px; border-radius: var(--round-chip); }
  .own button:global([data-cut]), .played button:global([data-cut]) { pointer-events: none; opacity: 0; }
  .own button, .played button { flex: none; min-width: 44px; height: 100%; }
  .own .difference { position: sticky; left: 0; z-index: 1; background: var(--bg); }
  .own:global([data-skipped]) .difference::after {
    content: '…'; position: absolute; left: 100%; top: 0; line-height: 44px; width: 14px; color: var(--muted);
  }
  button[aria-current] span { color: var(--accent-text); background: var(--accent); }
  button:hover:not([aria-current]) { background: var(--inset); }
  @container branch (max-width: 450px) {
    .long .trunk { display: none; }
    .long svg { width: 21px; }
    .long b { flex-basis: 40px; }
    .long .own, .long .played { gap: 1px; }
    .long button { font-size: var(--type-14); font-weight: var(--weight-medium); }
    .long .played span, .long .own button span { padding-inline: 3px; }
  }
  @container branch (max-width: 364px) {
    .long svg { width: 18px; }
    .long button { font-size: var(--type-13); }
  }
  @container branch (max-width: 335px) {
    .trunk { display: none; }
    svg { width: 23px; }
    b { flex-basis: 47px; }
    .own, .game { gap: 2px; }
  }
  @media (max-width: 350px) {
    button, .trunk { font-size: var(--type-13); }
    .fork { gap: 3px; padding-inline: 5px; }
    b { flex-basis: 43px; font-size: var(--type-12); }
    .played span { padding-inline: 2px; }
    .own, .game { gap: 0; }
  }
  /* With large text the Player's line takes as many rows as it needs, and the game's still scrolls sideways. */
  :global(html.page-scrolls) .fork {
    height: auto;
    .trunk, svg { display: none; }
    b { flex: none; margin-right: 8px; }
    .line, .own { height: auto; min-height: 44px; }
    .own { flex-wrap: wrap; overflow: visible; }
    .own button { height: 44px; }
    .own button:global([data-cut]) { opacity: 1; pointer-events: auto; }
    .own:global([data-skipped]) .difference::after { content: none; }
  }
</style>
