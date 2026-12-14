<script lang="ts">
  import { arrangeStrip } from './strip.ts';
  import { moveLabel, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
  import type { LineMove } from '@chess-coach/shared/engine-lines';
  import type { Variation } from '../lib/variation.svelte.ts';

  let { game, branch, split, next, ongoto, onnext, onback }: {
    game: PlayedMove[]; branch: Variation; split: number; next?: LineMove; ongoto: (ply: number) => void; onnext: (uci: string) => void; onback: () => void;
  } = $props();
  const from = $derived(branch.from ?? 0);
  const prior = $derived(game[from - 1]);
  const path = $derived(branch.line);
  function label(move: PlayedMove, index: number) {
    return !index || turnOf(move.fenBefore) === 'white' ? moveLabel(move.fenBefore, move.san) : move.san;
  }
  let choices = $state<HTMLElement>();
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
    <button type="button" class="game" onclick={onback} aria-label="Return to the recorded line">
      <b>Game</b>
      <span class="played">
        {#each game.slice(from, from + 3) as m, i (i)}<span class:difference={i === split}>{label(m, i)}</span>{/each}
        {#if from >= game.length}<span>Game over</span>{/if}
      </span>
    </button>
    <div class="line">
      <b>Yours</b>
      <div class="own" bind:this={choices}>
        {#each path.moves as m, i (i)}
          <button type="button" data-step={i + 1} class:difference={i === split} data-anchor={i === split ? '' : undefined}
            aria-current={path.cursor === i + 1 ? 'step' : undefined} class:ahead={i >= path.cursor}
            aria-label={`Your line, ${moveLabel(m.fenBefore, m.san)}`} onclick={() => ongoto(i + 1)}>
            <span>{label(m, i)}</span>
          </button>
        {/each}
        {#if next && path.atEnd}
          <button type="button" class="proposed" aria-label={`Engine line continues ${next.label}`} onclick={() => onnext(next!.uci)}><span>{next.san}</span></button>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .fork { container: branch / inline-size; display: flex; gap: 5px; align-items: center; width: 100%; min-width: 0; height: 96px; border-block: 1px solid var(--line); padding-inline: 10px; }
  .trunk { flex: none; font-size: 13.5px; font-weight: 570; }
  .tracks { min-width: 0; flex: 1; }
  b { flex: 0 0 49px; font-weight: 615; font-size: 12.5px; text-align: left; }
  svg { flex: none; }
  button { padding: 0; border: 0; color: var(--text); background: none; font-size: 15px; white-space: nowrap; line-height: 1.15; letter-spacing: -.03em; }
  button:focus-visible { outline-offset: -2px; }
  .game, .line, .own, .played { height: 44px; display: flex; align-items: center; gap: 4px; }
  .played { min-width: 0; overflow: hidden; flex-wrap: wrap; }
  .played span { line-height: 44px; padding: 0 5px; min-width: 44px; }
  .difference:not([aria-current]) { text-decoration: underline 2px; text-underline-offset: 4px; }
  .proposed { display: flex; align-items: center; gap: 6px; }
  .proposed::before { content: ''; width: 12px; border-top: 1px dashed var(--muted); }
  .proposed span, .ahead span { border: 1px dashed var(--muted); color: var(--muted); padding: 4px 7px; }
  .game { color: var(--muted); font-weight: 500; overflow: hidden; max-width: 100%; }
  /* Leave room for rounding the final scroll offset to whole pixels. */
  .own { min-width: 0; padding-inline-end: 2px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; position: relative; }
  .own button span { display: block; padding: 5px; border-radius: 5px; }
  .own button:global([data-cut]) { pointer-events: none; opacity: 0; }
  .own button { flex: none; min-width: 44px; height: 100%; }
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
    .long button { font-size: 14px; font-weight: 540; }
    .long .played span, .long .own button span { padding-inline: 3px; }
  }
  @container branch (max-width: 364px) {
    .long svg { width: 18px; }
    .long button { font-size: 13px; }
  }
  @container branch (max-width: 335px) {
    .trunk { display: none; }
    svg { width: 23px; }
    b { flex-basis: 47px; }
    .own, .game { gap: 2px; }
  }
  @media (max-width: 350px) {
    button, .trunk { font-size: 13px; }
    .fork { gap: 3px; padding-inline: 5px; }
    b { flex-basis: 43px; font-size: 11.5px; }
    .played span { padding-inline: 2px; }
    .own, .game { gap: 0; }
  }
</style>
