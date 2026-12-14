<script lang="ts">
  // A progress indicator only. It never opens a later step or exposes an
  // answer while a player is choosing a move.
  let { labels, current }: { labels: string[]; current: number } = $props();
</script>

<ol aria-label="Practice steps">
  {#each labels as label, i (label)}
    <li aria-current={i === current ? 'step' : undefined} class:done={i < current}>
      <span aria-hidden="true">{i < current ? '✓' : i + 1}</span>
      {label}
    </li>
  {/each}
</ol>

<style>
  ol {
    list-style: none; display: flex; align-items: center; flex: none; gap: 0.3rem;
    margin: 0 calc(-1 * var(--panel-pad)) 0.2rem; padding: 0.7rem var(--panel-pad);
    background: var(--rail); color: #d1e6dc; font-size: 0.825rem; font-weight: 600;
  }
  li { display: flex; gap: 0.4rem; align-items: center; white-space: nowrap; }
  li:not(:last-child) { flex-grow: 1; }
  li:not(:last-child)::after { content: ''; height: var(--hair); background: #659084; flex: 1; margin-inline: 0.2rem; }
  li[aria-current] { color: var(--cream); }
  span {
    display: grid; place-items: center; border: var(--hair) solid currentColor;
    width: 1.45rem; height: 1.45rem; border-radius: 50%; font-variant-numeric: tabular-nums;
  }
  li[aria-current] span { background: var(--cream); color: var(--rail); border-color: var(--cream); }
  .done span { background: #c1e0cd; color: var(--rail); border-color: transparent; }
  @media (min-width: 821px) and (min-height: 560px) {
    ol { margin-top: -1rem; }
  }
  @media (max-width: 820px) {
    ol {
      padding: 0.4rem var(--panel-pad); margin-bottom: 0; font-size: 0.8rem;
      background: var(--soft); color: var(--muted);
    }
    li[aria-current] { color: var(--accent); }
    li[aria-current] span { background: var(--accent); color: var(--accent-text); border-color: transparent; }
    span { width: 1.25rem; height: 1.25rem; }
  }
  @media (max-height: 620px), (max-width: 820px) and (max-height: 46rem), (max-width: 22rem) { ol { display: none; } }
  @container (max-width: 20rem) { ol { display: none; } }
</style>
