<script lang="ts">
  import type { Snippet } from 'svelte';
  import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { value, type Option } from './score.ts';
  import Icon from './Icon.svelte';

  let { options, side, ontry, panel, why, pawns = $bindable() }: {
    pawns: boolean; panel?: HTMLElement; options: Option[]; side: Side; ontry: (move: string) => void; why?: Snippet;
  } = $props();
  let table = $state<HTMLElement>();
  let heading = $state<HTMLHeadingElement>();
  let raised = $state(false);

  // A short window may show only the start of the table. Give a mouse,
  // keyboard and touch the same way to bring up all the alternatives.
  $effect(() => {
    const viewport = panel;
    const title = heading;
    const section = table;
    if (!viewport || !title || !section) return;
    const text = section.previousElementSibling;
    const update = () => {
      // A finger can leave the heading a few pixels short of the top. Bringing it up from there
      // would look like nothing happened, so the button goes back instead.
      raised = title.getBoundingClientRect().top <= viewport.getBoundingClientRect().top + title.offsetHeight / 2 ||
        viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;
    };
    // On a short phone, let a wrapped explanation push a partial heading
    // completely below the fold. Count space at scrollTop 0, even mid-scroll.
    const fit = () => {
      if (text) {
        const room = viewport.getBoundingClientRect().bottom - text.getBoundingClientRect().bottom - viewport.scrollTop;
        const row = Math.max(title.offsetHeight, title.parentElement!.offsetHeight);
        section.style.setProperty('--gap', room > 0 && room < row + 8 ? `${Math.ceil(room)}px` : '0px');
      }
      update();
    };
    fit();
    viewport.addEventListener('scroll', update);
    const resize = new ResizeObserver(fit);
    resize.observe(viewport);
    resize.observe(title);
    if (text) resize.observe(text);
    return () => {
      viewport.removeEventListener('scroll', update);
      resize.disconnect();
    };
  });

  function jump() {
    if (!panel || !heading) return;
    if (raised) panel.scrollTop = 0;
    else panel.scrollTop += heading.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  }
  const unit = $derived(pawns ? 'White evaluation' : `${SIDE_NAMES[side]} chances`);
</script>

{#if options.length}
  <section aria-label="Compare moves" class:paired={!!why} bind:this={table}>
    {#if why}<div class="why">{@render why()}</div>{/if}
    <header>
      <h2 bind:this={heading}>
        <span>Compare moves</span>
        <button type="button" class="jump" onclick={jump}
          aria-label={raised ? 'Back to the move explanation' : 'Show the move comparison table'}>
          Compare moves <Icon name="down" reverse={raised} size={15} />
        </button>
      </h2>
      <button type="button" class="units" aria-label={`Showing ${unit}. Switch to ${pawns ? 'winning chances' : 'evaluation for White'}`}
        title="Change units" onclick={() => pawns = !pawns}>
        <span class:active={!pawns}>Win %</span> / <span class:active={pawns}>Pawns</span> <Icon name="flip" size={14} />
      </button>
    </header>
    <div class="ranks" class:pawns aria-hidden="true">
      {#if pawns}
        {#each [0,1,2,3] as i (i)}<span>{options[0]?.moves[i]?.number ?? ''}</span>{/each}
      {:else}
        <span>Move</span><span>Reply</span>
      {/if}
      <span>{pawns ? 'White' : unit}</span>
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
        <b class:mate={option.chances.mate && !pawns}>{value(option.chances, pawns)}</b>
        <Icon name="right" size={14} />
      </button>
    {/each}
  </section>
{:else if why}
  {@render why()}
{/if}

<style>
  section { border-top: 1px solid var(--text); container-type: inline-size; }
  .paired { border-top: 0; }
  .why { border-bottom: 1px solid var(--text); }
  h2 { margin: 0; font-size: 17px; font-weight: 725; letter-spacing: -.045em; }
  header { display: flex; justify-content: space-between; align-items: center; }
  header button { display: flex; gap: 5px; align-items: center; min-height: 42px; padding-left: 8px; font-size: 13px; font-weight: 470; color: var(--muted); }
  .jump { display: none; color: var(--text); font: inherit; letter-spacing: inherit; padding: 0; }
  @container commentary (max-height: 720px) {
    h2 > span { display: none; }
    .jump { display: flex; }
    header button { min-height: 38px; }
  }
  .active { color: var(--text); font-weight: 615; }
  button { color: var(--text); padding: 0; border-radius: 0; background: none; }
  button:focus-visible { outline-offset: -2px; }
  button:hover { background: var(--inset); }
  .ranks, .option { display: grid; grid-template-columns: 27% 19% minmax(0, 1fr) 45px 18px; align-items: center; column-gap: 4px; }
  .pawns { grid-template-columns: repeat(4, minmax(0, 1fr)) 62px 18px; }
  .ranks { font: 11px var(--mono); letter-spacing: .035em; text-transform: uppercase; color: var(--muted); height: 26px; border-bottom: 1px solid var(--text); }
  .ranks span:last-child { grid-column: -4 / -2; text-align: right; }
  .ranks.pawns span:last-child { grid-column: -3 / -2; }
  .option { width: 100%; min-height: 36px; border-bottom: 1px solid var(--line); text-align: left; font-weight: 490; font-size: 14px; }
  .move { display: flex; gap: 6px; align-items: baseline; }
  small { font-size: 12px; font-weight: 560; }
  .answer { color: var(--text); }
  .option span:first-child, b { font-weight: 670; }
  .option span.long { letter-spacing: -.04em; font-size: 12px; }
  .option :global(svg) { color: var(--muted); }
  b { text-align: right; font-size: 14px; font-weight: 590; }
  .mate { grid-column: -4 / -2; }
  .bar { height: 7px; background: var(--inset); display: block; position: relative; color: var(--muted); }
  .bar::after { content: ''; position: absolute; width: 1px; inset: -2px auto -2px 50%; background: var(--muted); opacity: .6; }
  i { display: block; height: 100%; background: currentColor; opacity: .66; }
  .played { color: var(--played-ink); }
  .best { color: var(--accent); }
  .played .bar, .best .bar, .played :global(svg), .best :global(svg) { color: inherit; }
  .played i, .best i { opacity: 1; }
  .pawns.played span:first-child { text-decoration: underline; text-underline-offset: 3px; }
  @container (max-width: 350px) {
    .ranks, .option { grid-template-columns: 32% 20% minmax(0, 1fr) 39px 14px; }
    .pawns { grid-template-columns: repeat(4, minmax(0, 1fr)) 49px 14px; }
    .move { gap: 4px; }
    .move.long small { display: none; }
    .ranks, small { font-size: 10.5px; }
    .option, b { font-size: 13px; }
  }
  @container commentary (max-height: 720px) {
    .option { min-height: 33px; }
  }
  @media (pointer: coarse), (max-width: 820px) {
    .option, header button { min-height: 44px; }
  }
  /* Keep both ways into the analysis in one complete row above the
     fixed buttons. The units and every move stay in the same scroll. */
  @container reading (max-height: 270px) {
    section { margin-block-start: var(--gap); }
    .paired { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
    .paired header { display: contents; }
    .paired .why, .paired h2 { display: flex; align-items: center; border-bottom: 1px solid var(--line); }
    .paired h2 { font-size: 15px; font-weight: 615; letter-spacing: -.025em; }
    .paired h2 > span { display: none; }
    .paired h2::before { content: ''; height: 22px; border-left: 1px solid var(--line); }
    .paired .jump { display: flex; flex: 1; justify-content: space-between; padding-left: 12px; }
    .paired .units, .paired .ranks, .paired .option { grid-column: 1 / -1; }
    .paired .units { justify-content: end; }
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
