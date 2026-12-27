<script lang="ts">
  // Each row covers one full move. The two points on that row are the
  // positions after White and Black, even if this game starts with Black.
  import { moveLabel, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
  import type { GameDetail, Review } from '@chess-coach/shared/protocol';
  import { chances, notation, scoreRows, type ScoreMove } from './score.ts';
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let { review, moves: all, game, current, result, through, onpick, onsummary, summarisable, title }: {
    review: Review; moves: ScoreMove[]; game: GameDetail; current: number; result: string; through?: number;
    onpick: (ply: number) => void;
    /** Opens the game's summary. Without it, this is the summary's own list, which scrolls with the rest. */
    onsummary?: () => void;
    /** Whether it would show now. */
    summarisable?: boolean;
    /** The game's name, over its moves. */
    title?: Snippet;
  } = $props();

  const moves = $derived(through === undefined ? all : all.slice(0, through));
  const rows = $derived(scoreRows(moves));
  const side = $derived(game.playerSide);
  const offsets = $derived(moves[0] && turnOf(moves[0].fenBefore) === 'black' ? 1 : 0);
  const dots = $derived(moves.slice(0, review.moves.length).map((m, i) => ({
    ply: m.ply, y: i + offsets + 0.5, c: chances(review, m.ply, side),
    moment: review.moments.some((k) => k.ply === m.ply),
  })));
  const line = $derived(dots.map((d) => `${d.c?.percent ?? 50},${d.y}`).join(' '));
  let list = $state<HTMLElement>();

  $effect(() => {
    const wanted = Math.max(current, 1);
    const body = list;
    if (!body || !onsummary) return;
    function reveal() {
      const row = body?.querySelector<HTMLButtonElement>(`button[data-ply="${wanted}"]`);
      if (!row || !body) return;
      // The step keys move along the score. Tab leaves it in one press.
      if (body.contains(document.activeElement)) row.focus({ preventScroll: true });
      const top = row.offsetTop;
      if (top < body.scrollTop || top + row.offsetHeight > body.scrollTop + body.clientHeight) {
        body.scrollTop = Math.max(0, top - body.clientHeight / 2);
      }
    }
    reveal();
    const watch = new ResizeObserver(reveal);
    watch.observe(body);
    return () => watch.disconnect();
  });
</script>

<section class="record" class:plain={!onsummary} aria-label="Game moves">
  <header>
    {#if title}{@render title()}{:else}<h2>Moves</h2>{/if}
    <span class="visually-hidden">{game.result === '0-1' ? 'Black won' : game.result === '1-0' ? 'White won' : game.result === '1/2-1/2' ? 'Draw' : ''}</span>
    <b>{result}</b>
  </header>
  <div class="score-head" aria-hidden="true">
    <span>#</span><span>White</span><span>Black</span><span>{dots.length ? 'Win %' : ''}</span>
  </div>
  <div class="list" bind:this={list}>
    <div class="paper">
      {#each rows as row (row.number)}
        <div class="score-row" class:selected={row.white?.ply === current || row.black?.ply === current}>
          <span>{row.number}</span>
          {#each [row.white, row.black] as move, j (j)}
            {#if move}
              {@const label = [moveLabel(move.fenBefore, move.san), move.grade, dots[move.ply - 1]?.c?.text].filter(Boolean).join(', ')}
              <button data-ply={move.ply} type="button" tabindex={move.ply === Math.max(current, 1) ? 0 : -1} title={label}
                aria-label={label} aria-current={current === move.ply ? 'step' : undefined}
                class:long={move.san.length + notation(move.grade).length >= 7}
                class:marked={!!notation(move.grade)} onclick={() => onpick(move.ply)}
              >{move.san}<strong>{notation(move.grade)}</strong></button>
            {:else}
              <span>…</span>
            {/if}
          {/each}
        </div>
      {/each}
      {#if dots.length}
        <div class="graph" role="img" aria-label={`${SIDE_NAMES[side]}’s winning chances after each move. The centre line is 50%.`}>
          <svg viewBox={`0 0 100 ${2 * rows.length}`} preserveAspectRatio="none" aria-hidden="true">
            <polygon points={`0,0 ${line} 0,${dots.at(-1)?.y}`} fill="currentColor" opacity="0.08" />
            <path d={`M50 0V${rows.length * 2}`} stroke="currentColor" stroke-dasharray="2 2" opacity=".6" vector-effect="non-scaling-stroke"/>
            <polyline points={line} fill="none" stroke="currentColor" stroke-width="1.35" vector-effect="non-scaling-stroke"/>
          </svg>
          {#each dots.filter((d) => d.moment || d.ply === current) as dot (dot.ply)}
            <i class:here={dot.ply === current} class:moment={dot.moment} style:left={(dot.c?.percent ?? 50) + '%'} style:top={dot.y / (2 * rows.length) * 100 + '%'}></i>
          {/each}
        </div>
      {/if}
    </div>
  </div>
  <div class="key">{#if dots.length}<span>{SIDE_NAMES[side]} chances</span><span>50% line</span>{/if}</div>
  <!-- At the start of the game the summary is what is shown. -->
  {#if onsummary && summarisable && current && review.moves.length}
  <button type="button" class="summary" onclick={onsummary}>
    <Icon name="book" size={16} /> Game summary <span>{rows.length} {rows.length === 1 ? 'move' : 'moves'}</span>
  </button>
  {/if}
</section>

<style>
  .record { container: record / inline-size; --chart: 26%; display: grid; grid-template-rows: var(--bar) 25px minmax(0, 1fr) var(--bar) var(--foot); min-width: 0; }
  header, .key, .summary { display: flex; align-items: center; gap: 9px; }
  header { border-bottom: 2px solid currentColor; }
  header h2 { margin: 0 auto 0 0; font-size: var(--type-18); }
  header b { white-space: nowrap; }
  .summary { border-top: 1px solid var(--text); }
  button { padding: 0; border-radius: 0; background: none; color: var(--text); font-size: var(--type-14); }
  button:hover { background: var(--inset); }
  button:focus-visible { outline-offset: -2px; }
  .key, header span, .summary span { color: var(--muted); font-size: var(--type-13); font-weight: var(--weight-text); }
  .key { justify-content: space-between; border-top: 1px solid var(--text); }
  .key span:last-child { text-align: right; font: var(--type-12) var(--mono); }
  .key span:last-child::before { content: ''; display: inline-block; height: 11px; margin-right: 5px; border-left: 1px dashed currentColor; vertical-align: -.07em; }
  @container record (max-width: 218px) {
    .summary span { display: none; }
    .key { gap: 3px; }
  }
  .summary span { margin-left: auto; }
  .score-head, .score-row {
    display: grid; grid-template-columns: 13% repeat(2, minmax(0,1fr)) var(--chart);
    box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--text) 21%, transparent);
  }
  .score-head, .score-row > span { color: var(--muted); font: var(--type-12) var(--mono); }
  .score-head { text-transform: uppercase; padding-block: 4px; }
  .score-head span { padding-left: 5px; }
  .score-head span:last-child { padding: 0; text-align: center; }
  .list { min-height: 0; overflow-y: auto; scrollbar-width: thin; overscroll-behavior: contain; position: relative; }
  .paper { position: relative; }
  .score-row { height: 24px; }
  .score-row.selected { background: var(--inset); }
  .score-row > span { padding-left: 5px; display: flex; align-items: center; }
  .score-row button { font-weight: var(--weight-text); text-align: left; padding-left: 5px; letter-spacing: var(--space-tight); white-space: nowrap; }
  .score-row button.long { font-size: clamp(11px, 1vw, 13px); letter-spacing: var(--space-tighter); padding-left: 1px; }
  .score-row .marked { font-weight: var(--weight-bold); }
  strong { color: var(--played-ink); margin-left: 2px; }
  .score-row button[aria-current] { color: var(--primary-text); background: var(--primary); font-weight: var(--weight-bold); }
  [aria-current] strong { color: inherit; }
  .graph { position: absolute; inset: 0 1.8% 0 auto; width: calc(var(--chart) - 3.6%); pointer-events: none; }
  svg { width: 100%; height: 100%; }
  i { position: absolute; border-radius: 50%; width: 7px; height: 7px; background: var(--text); border: 1px solid var(--bg); transform: translate(-50%, -50%); }
  i.moment { background: var(--played-ink); }
  i.here { width: 11px; height: 11px; }
  @media (pointer: coarse) { .score-row { height: 44px; } }
  /* On the summary's page the heading is the page's, and one scroll covers both. */
  .plain { display: block; }
  .plain :is(header, .key) { display: none; }
  .plain .list { overflow: visible; }
  :global(html.page-scrolls) .score-row { height: 44px; }
</style>
