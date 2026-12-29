<script lang="ts">
  import { tick } from 'svelte';
  import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { valueOfLine, type Option } from './score.ts';
  import Icon from './Icon.svelte';

  // Closed until the Player asks for it: the explanation above gives the move played and the best one.
  let { options, side, ontry, panel, open = $bindable(), pawns = $bindable() }: {
    open: boolean; pawns: boolean; panel?: HTMLElement; options: Option[]; side: Side; ontry: (move: string) => void;
  } = $props();
  let heading = $state<HTMLHeadingElement>();
  let table = $state<HTMLElement>();

  /** The rows come into view, as many as fit under the heading. */
  async function toggle(): Promise<void> {
    open = !open;
    await tick();
    const [view, title, all] = [panel, heading, table].map((e) => e?.getBoundingClientRect());
    if (open && panel && view && title && all) panel.scrollTop += Math.max(0, Math.min(title.top - view.top, all.bottom - view.bottom));
  }
  const unit = $derived(pawns ? 'White evaluation' : `${SIDE_NAMES[side]} chances`);
</script>

{#if options.length}
  <section aria-label="Compare moves" bind:this={table}>
    <header>
      <h2 bind:this={heading}>
        <button type="button" class="jump" aria-expanded={open} onclick={toggle}>
          Compare moves <Icon name="down" reverse={open} size={15} />
        </button>
      </h2>
      {#if open}<button type="button" class="units" aria-label={`Showing ${unit}. Switch to ${pawns ? 'winning chances' : 'evaluation for White'}`}
        title="Change units" onclick={() => pawns = !pawns}>
        <span class:active={!pawns}>Win %</span> / <span class:active={pawns}>Pawns</span> <Icon name="flip" size={14} />
      </button>{/if}
    </header>
    {#if open}
    {#if !pawns}<p class="muted">Points from 100 games at your level. A draw is half.</p>{/if}
    <div class="ranks" class:pawns aria-hidden="true">
      {#if pawns}
        {#each [0,1,2,3] as i (i)}<span>{options[0]?.moves[i]?.number ?? ''}</span>{/each}
      {:else}
        <span>Move</span><span>Reply</span>
      {/if}
      <span>{pawns ? 'White' : SIDE_NAMES[side]}</span>
    </div>
    {#each options as option (option.moves[0]!.uci)}
      {@const first = option.moves[0]!}
      {@const words = option.moves.slice(0, 4).map((p) => p.label).join(' ')}
      {@const score = pawns ? `White evaluation ${option.chances.evaluation}` : option.chances.text}
      <button type="button" class="option" class:pawns class:best={option.best} class:played={option.played}
        aria-label={`Try ${first.label}${option.best ? ', best' : ''}${option.played ? ', played' : ''}. ${words}. ${score}`}
        title={`${words} · ${score}`} data-trial={first.uci} onclick={() => ontry(first.uci)}>
        {#if pawns}
          {#each [0,1,2,3] as i (i)}
            {@const san = option.moves[i]?.san ?? ''}
            <span class:long={san.length > 5}>{san}</span>
          {/each}
        {:else}
          <span class="move" class:long={first.san.length > 5}>
            {first.san}
            {#if option.best || option.played}
              <small>{option.played ? 'Played' : 'Best'}</small>
            {/if}
          </span>
          {@const answer = option.moves[1]?.san ?? '—'}
          <span class="answer" class:long={answer.length > 5}>{answer}</span>
          {#if !option.chances.mate}
            <span class="bar"><i style:width={option.chances.percent + '%'}></i></span>
          {/if}
        {/if}
        <b class:mate={option.chances.mate && !pawns}>{valueOfLine(option.chances, pawns)}</b>
        <Icon name="right" size={14} />
      </button>
    {/each}
    {/if}
  </section>
{/if}

<style>
  section { border-top: 1px solid var(--text); container-type: inline-size; }
  h2 { margin: 0; font-size: var(--type-16); font-weight: var(--weight-heavy); letter-spacing: var(--space-tighter); }
  p { margin: 0 0 6px; font-size: var(--type-13); }
  header { display: flex; justify-content: space-between; align-items: center; }
  header button { display: flex; gap: 5px; align-items: center; min-height: 42px; padding-left: 8px; font-size: var(--type-13); font-weight: var(--weight-text); color: var(--muted); }
  .jump { color: var(--text); font: inherit; letter-spacing: inherit; padding: 0; }
  @container commentary (max-height: 720px) {
    header button { min-height: 38px; }
  }
  .active { color: var(--text); font-weight: var(--weight-strong); }
  button { color: var(--text); padding: 0; border-radius: 0; background: none; }
  button:focus-visible { outline-offset: -2px; }
  button:hover { background: var(--inset); }
  .ranks, .option { display: grid; grid-template-columns: 27% 19% minmax(0, 1fr) 45px 18px; align-items: center; column-gap: 4px; }
  .pawns { grid-template-columns: repeat(4, minmax(0, 1fr)) 62px 18px; }
  .ranks { font: var(--type-11) var(--mono); letter-spacing: var(--space-wide); text-transform: uppercase; color: var(--muted); height: 26px; border-bottom: 1px solid var(--text); }
  .ranks span:last-child { grid-column: -4 / -2; text-align: right; }
  .ranks.pawns span:last-child { grid-column: -3 / -2; }
  .option { width: 100%; min-height: 36px; border-bottom: 1px solid var(--line); text-align: left; font-weight: var(--weight-medium); font-size: var(--type-14); }
  .move { display: flex; gap: 6px; align-items: baseline; }
  small { font-size: var(--type-12); font-weight: var(--weight-medium); }
  .answer { color: var(--text); }
  .option span:first-child, b { font-weight: var(--weight-bold); }
  .option span.long { letter-spacing: var(--space-tighter); font-size: var(--type-12); }
  .option :global(svg) { color: var(--muted); }
  b { text-align: right; font-size: var(--type-14); font-weight: var(--weight-strong); }
  .mate { grid-column: -4 / -2; }
  .bar { height: 7px; background: var(--inset); display: block; position: relative; color: var(--muted); }
  .bar::after { content: ''; position: absolute; width: 1px; inset: -2px auto -2px 50%; background: var(--muted); opacity: .6; }
  i { display: block; height: 100%; background: currentColor; opacity: .66; }
  .played { color: var(--played-ink); }
  .best { color: var(--best-ink); }
  .played .bar, .best .bar, .played :global(svg), .best :global(svg) { color: inherit; }
  .played i, .best i { opacity: 1; }
  .pawns.played span:first-child { text-decoration: underline; text-underline-offset: 3px; }
  @container (max-width: 350px) {
    .ranks, .option { grid-template-columns: 32% 20% minmax(0, 1fr) 39px 14px; }
    .pawns { grid-template-columns: repeat(4, minmax(0, 1fr)) 49px 14px; }
    .move { gap: 4px; }
    .move.long small { display: none; }
    .ranks, small { font-size: var(--type-11); }
    .option, b { font-size: var(--type-13); }
  }
  @container commentary (max-height: 720px) {
    .option { min-height: 33px; }
  }
  @media (pointer: coarse), (max-width: 820px) {
    .option, header button { min-height: 44px; }
  }
  /* With large text there is room for the move, its reply and the number, not for the bar between them. */
  :global(html.page-scrolls) {
    .ranks, .option { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto 18px; }
    .ranks { height: auto; align-items: end; }
    .ranks span:last-child { grid-column: 3 / -1; }
    .bar, .move small, .pawns span:nth-child(3), .pawns span:nth-child(4) { display: none; }
    .mate { grid-column: 3; }
    header { flex-wrap: wrap; }
    .units { white-space: nowrap; }
  }
</style>
