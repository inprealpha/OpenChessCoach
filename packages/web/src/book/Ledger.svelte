<script lang="ts">
  import { playLine, type PlayedMove } from '@chess-coach/shared/chess';
  import type { Counterplay } from '@chess-coach/shared/counterplay';
  import Icon from '../components/StudyIcon.svelte';
  import { name, type Retry, type Step, type View } from './decision.ts';

  let { card, step, retry, view, inspect, shown }: {
    card: Counterplay;
    step: Step;
    retry?: Retry;
    view: View;
    inspect: (v: View) => void;
    shown: boolean;
  } = $props();
  const game = $derived(playLine(card.fen, [card.played, card.plan, ...(card.gameReply ? [card.gameReply] : [])]));
  const finding = $derived(step.stage === 'setup' || step.stage === 'reply');
  const hidden = $derived(finding && card.played === card.stop);
  const follow = $derived(step.stage === 'compare' ? playLine(step.change.fenAfter, step.fact?.continuation ?? []) : []);
  const changing = $derived(step.stage === 'repair' || step.stage === 'compare');
  const onPlan = $derived(step.stage === 'compare' && (view === 'plan' || view === 'reply'));
  const submitted = $derived(shown ? 'Example' : 'Your line');
</script>

{#snippet heading(label: string, current = false)}
  <th scope="row" aria-current={current ? 'true' : undefined}>
    <span>{label}{#if current}<Icon name="arrow" size={16} />{/if}</span>
  </th>
{/snippet}

{#snippet move(m?: PlayedMove, missing = false, muted = false, active = false, position?: View)}
  <td class:muted class:active class:missing>
    {#if m}
      {@const text = name(m)}
      {#if position && step.stage === 'compare'}
        <button type="button" aria-pressed={view === position} onclick={() => inspect(position)} aria-label={'Show ' + text}>
          <span class="number">{text.slice(0, text.indexOf(' '))}</span> {m.san}
        </button>
      {:else}
        <span class="number">{text.slice(0, text.indexOf(' '))}</span> {m.san}
      {/if}
    {:else if missing}
      <span class="token" aria-label="Choose this move">?</span>
    {:else}
      <span class="blank" aria-label="Unrevealed move">···</span>
    {/if}
  </td>
{/snippet}

<table class:exchange={!!follow[1]} aria-label={changing ? 'Compare the plans' : 'The game and this line'}>
  <tbody>
    {#if retry?.counter && step.stage === 'reply'}
      <tr>
        {@render heading(submitted, view === 'reply')}
        {@render move(step.first)}
        {@render move(step.plan)}
        {@render move(retry.move, false, false, view === 'reply')}
      </tr>
      <tr>
        {@render heading('Instead', view === 'change')}
        {@render move(step.first)}
        {@render move(retry.counter, false, false, view === 'change')}
        {@render move()}
      </tr>
    {:else}
      <tr>
        {#if step.stage === 'repair' || step.stage === 'compare'}
          {@render heading('Plan', onPlan)}
          {@render move(step.first)}
          {@render move(step.plan, false, false, step.stage === 'compare' && view === 'plan', 'plan')}
          {@render move(step.reply, false, false, step.stage === 'compare' && view === 'reply', 'reply')}
          {#if follow[1]}<td></td>{/if}
        {:else}
          {@render heading('Game')}
          {@render move(hidden ? undefined : game[0])}
          {@render move(game[1])}
          {@render move(finding ? undefined : game[2])}
        {/if}
      </tr>
      <tr>
        {@render heading(submitted, !onPlan)}
        {#if step.stage === 'setup'}
          {@render move(retry?.move, !retry, false, !!retry)}
          {@render move(retry ? undefined : game[1], false, true)}
          {@render move()}
        {:else}
          {@render move(step.first)}
          {#if step.stage === 'compare'}
            {@render move(step.change, false, false, view === 'change', 'change')}
            {@render move(follow[0], false, false, view === 'follow', 'follow')}
            {#if follow[1]}{@render move(follow[1], false, false, view === 'answer', 'answer')}{/if}
          {:else if step.stage === 'repair'}
            {@render move(retry?.move, !retry, false, !!retry)}
            {@render move()}
          {:else}
            {@render move(step.plan)}
            {@render move(step.stage === 'proof' ? step.reply : retry?.move, step.stage === 'reply' && !retry, false, step.stage === 'proof' || !!retry)}
          {/if}
        {/if}
      </tr>
    {/if}
  </tbody>
</table>

<style>
  table {
    width: 100%; table-layout: fixed; border-collapse: collapse; border-block: 1px solid var(--accent);
    font-size: min(0.9375rem, 4.6cqi); letter-spacing: -0.035em; line-height: 1.12; font-weight: 545;
  }
  th, td { text-align: left; height: var(--line-height, 2rem); padding: 0; }
  th { width: 28%; font-weight: 730; border-right: var(--hair) solid var(--line); padding-right: 0.35rem; }
  th > span { display: flex; gap: 0.125rem; align-items: center; justify-content: space-between; }
  th :global(svg) { color: var(--accent); flex: none; }
  tr + tr { border-top: var(--hair) solid var(--line); }
  td { padding: 0.15rem 0.18rem 0.15rem min(0.56rem, 2cqi); overflow-wrap: anywhere; }
  td:nth-child(3) { width: 27%; }
  td:last-child { width: 22%; }
  td:last-child .number { display: none; }
  .exchange th { width: 24%; }
  .exchange th :global(svg), .exchange td:nth-child(n + 3) .number { display: none; }
  .exchange td:nth-child(2) { width: 21%; }
  .exchange td:nth-child(3) { width: 16%; }
  .exchange td:last-child { width: 20%; }
  .exchange td, .exchange th { font-size: min(0.9375rem, 4.4cqi); }
  .muted, .blank { color: var(--muted); }
  .token {
    display: inline-grid; place-items: center; width: 2.1rem; max-width: 100%; line-height: 1.45;
    background: var(--accent); color: var(--accent-text); font-weight: 765; font-size: 1rem;
  }
  td.active { background: var(--soft); color: var(--accent); font-weight: 730; }
  td:has(button) { padding: 0; }
  button {
    background: none; color: inherit; width: 100%; height: 100%; min-height: var(--tap); padding: 0.2rem;
    line-height: inherit; font-weight: inherit; text-decoration: underline; text-underline-offset: 0.2em;
  }
  button[aria-pressed='true'] { text-decoration: none; box-shadow: inset 0 -3px var(--accent); }
  button:hover { color: var(--accent); }
  @container (max-width: 21rem) { .number { font-size: 0.85em; } }
  @container (max-width: 19.5rem) { th :global(svg) { display: none; } }
</style>
