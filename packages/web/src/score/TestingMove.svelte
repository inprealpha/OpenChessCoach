<script lang="ts">
  // Of a few equally sound moves, which is hardest to answer? The Player picks one first, then sees
  // how many go wrong after each, and how.
  import { onMount, tick } from 'svelte';
  import { otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import { inTen, type TestingMove } from '@chess-coach/shared/testing-move';
  import { toYou } from '../lib/to-you.ts';
  import { whyTrapFails } from './explain-move.ts';

  let { testing, side, picked, onpick, onshow, arrived }: {
    testing: TestingMove;
    side: Side;
    /** The Player's answer, once given. */
    picked: string | undefined; onpick: (uci: string) => void;
    /** Plays a line on the board, from before the move. */
    onshow: (line: string[]) => void;
    /** Whether the Player came for the question, asked once. */
    arrived: () => boolean;
  } = $props();

  const them = $derived(SIDE_NAMES[otherSide(side)]);
  const count = $derived(['', '', 'Both', 'All three', 'All four'][testing.moves.length]);
  const hardest = $derived(testing.moves.find((m) => m.uci === testing.uci)!);
  const trap = $derived(testing.trap);
  const why = $derived(toYou(whyTrapFails(trap, testing.point), side));

  let section = $state<HTMLElement>();
  let list = $state<HTMLElement>();

  // The pane goes back to where it was left first, and the table below it gets its height.
  onMount(() => {
    if (arrived()) void tick().then(tick).then(() => section?.querySelector('h3')?.scrollIntoView({ block: 'start' }));
  });

  /** The answer comes into view, and in a phone's short pane as much of it as fits under the numbers. */
  function pick(uci: string): void {
    onpick(uci);
    void tick().then(() => {
      if (section!.offsetHeight <= section!.parentElement!.clientHeight) section!.scrollIntoView({ block: 'nearest' });
      else list!.scrollIntoView({ block: 'start' });
    });
  }

  function often(wrong: number): string {
    const n = inTen(wrong);
    return n > 1 ? `${n} in 10` : 'Few';
  }
</script>

<section class="testing" bind:this={section} aria-label={`Which move is hardest for ${them} to answer?`}>
  <h3>Which move is hardest for {them} to answer?</h3>
  <p>{#if picked}Players at this level who go wrong after each, estimated from similar positions:{:else}{count} are about equally good. Put yourself in {them}’s place.{/if}</p>
  <ul bind:this={list}>
    {#each testing.moves as m (m.uci)}
      <li class:hardest={!!picked && m === hardest}>
        <button type="button" class="secondary" class:picked={picked === m.uci}
          aria-label={picked ? `Show ${m.san} on the board` : m.san} onclick={() => (picked ? onshow([m.uci]) : pick(m.uci))}>{m.san}</button>
        {#if picked}
          <span>{often(m.wrong)}</span>
          {#if picked === m.uci}<small>Your pick</small>{/if}
        {/if}
      </li>
    {/each}
  </ul>
  <div aria-live="polite">
    {#if picked}
      <p>{picked === testing.uci ? 'Yes,' : 'It’s'} <b>{hardest.san}</b>. {them}’s usual mistake is <b>{trap.move.san}</b>. {why}</p>
      <button type="button" class="secondary" onclick={() => onshow([testing.uci, trap.move.uci, ...trap.replies.slice(0, 1)])}>Show it on the board</button>
    {/if}
  </div>
</section>

<style>
  .testing { margin: 18px 0; padding-top: 14px; border-top: 1px solid var(--line); }
  /* Until the Player picks, the question stands alone. */
  .testing:first-child { margin-top: 0; border-top: 0; }
  h3 { scroll-margin-top: 6px; margin: 0 0 4px; font-size: var(--type-16); font-weight: var(--weight-heavy); letter-spacing: var(--space-tighter); }
  p { margin: 0 0 10px; line-height: 1.45; text-wrap: pretty; }
  ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); gap: 6px; margin: 0 0 12px; padding: 0; list-style: none; scroll-margin-top: 8px; }
  li { display: grid; align-content: start; text-align: center; }
  li button { min-height: 44px; padding: 0 4px; font-weight: var(--weight-strong); }
  .picked { border-color: var(--text); }
  li span { margin-top: 4px; }
  .hardest span { font-weight: var(--weight-heavy); }
  li small { color: var(--muted); }
  @media (pointer: coarse) { button { min-height: 44px; } }
</style>
