<script lang="ts">
  import { tick } from 'svelte';
  import { SIDE_NAMES } from '@chess-coach/shared/chess';
  import Icon from '../score/Icon.svelte';
  import { source, type Decision } from './cards.ts';
  import { italian, notation, pairs, score, title } from './comparison.ts';
  import Compare from './Compare.svelte';
  import type { Practice } from './evidence.ts';
  import FromGames from './FromGames.svelte';
  import SwitchHeader from './SwitchHeader.svelte';
  import './switch.css';

  let { onreview }: { onreview?: () => void } = $props();
  let chosen = $state.raw<Decision>();
  let practice = $state<Practice>({ dismissed: [] });
  let personal = $state(false);
  let about = $state<HTMLDialogElement>();
  let root = $state<HTMLElement>();

  function focusTop() {
    root?.querySelector<HTMLButtonElement>('h1 button')?.focus({ preventScroll: true });
  }

  // Opening a pair removes the list. Find the new button when the list comes back.
  function focusEntry(key?: string) {
    const button = key && root?.querySelector<HTMLButtonElement>(`[data-entry="${key}"]`);
    if (button) button.focus();
    else focusTop();
  }

  // Only take the public comparison into practice. Request updated game evidence on return.
  async function compare(decision: Decision) {
    chosen = decision;
    await tick();
    focusTop();
  }

  async function close() {
    const entry = personal ? undefined : chosen?.key;
    chosen = undefined;
    await tick();
    focusEntry(entry);
  }

  async function useGames(on: boolean) {
    if (!on) practice = { dismissed: [] };
    personal = on;
    await tick();
    focusEntry(on ? undefined : 'games');
  }
</script>

<section bind:this={root} class="os" aria-label="Opening switch">
  {#if chosen}
    <Compare decision={chosen} back={close} {personal} {onreview} />
  {:else if personal}
    <FromGames bind:practice back={() => useGames(false)} choose={compare} {onreview} />
  {:else}
    <div class="os-index">
      <SwitchHeader title="Opening switch" label="About" action={() => about?.showModal()} {onreview} />
      <div class="os-index-body">
        <section class="os-lead">
          <span class="os-code">WHITE &nbsp; {score(italian.prefix)}</span>
          <h2>Italian Game</h2>
          <p>Can the knight jump to g5? Try it, then change Black’s last move.</p>
          <div class="os-actions">
            <button data-entry="games" onclick={() => useGames(true)}>Use my games</button>
            <button data-entry={italian.key} class="os-cta" onclick={() => compare(italian)}>Try it <Icon name="arrow" /></button>
          </div>
        </section>
        <section class="os-list">
          <div class="os-row"><h2>More openings</h2><span class="os-code">{pairs.length - 1} pairs</span></div>
          {#each pairs.filter(pair => pair.key !== italian.key) as pair (pair.key)}
            <button data-entry={pair.key} class="os-item os-pair" onclick={() => compare(pair)}>
              <span>{title(pair)}<small>{notation(pair.usual.reply)} &nbsp; or &nbsp; {notation(pair.changed.reply)}</small></span>
              <span class="os-side">{SIDE_NAMES[pair.side]}</span><Icon name="right" size={19} />
            </button>
          {/each}
        </section>
      </div>
    </div>
    <dialog class="os-menu" aria-label="About Opening switch" bind:this={about}>
      <h2>Change one reply</h2>
      <p>Pick your move on the board or in the lower row. Switch the other side’s move above it. Tap the explanation to see more.</p>
      <p>The positions come from {source}. The Engine checked the plans on this device’s cards in advance. Follow one example, or play both sides yourself.</p>
      <p>Use my games looks for a match on your desktop. Your games don’t change. This activity doesn’t save new answers or call the Coach.</p>
      <form method="dialog"><button class="os-cta">Back to pairs</button></form>
    </dialog>
  {/if}
</section>
