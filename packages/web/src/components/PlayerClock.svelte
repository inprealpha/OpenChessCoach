<script lang="ts">
  // The Player's own time in an Engine Game. The opponent answers almost at once, so it has none.
  import { clockText } from '@chess-coach/shared/move-times';
  import type { Saved } from '../lib/game-slot.ts';

  interface Props {
    clock: NonNullable<Saved['clock']>;
    running: boolean;
    /** The game stands still at a mistake, and says so. */
    stopped: boolean;
    onout: () => void;
  }
  let { clock = $bindable(), running, stopped, onout }: Props = $props();

  const TICK = 100;
  /** A computer that slept, or a page the system froze, took no time from the Player. */
  const LONGEST = 1000;
  const LOW = 20_000;

  let hidden = $state(document.hidden);
  const low = $derived(clock.left < LOW);

  $effect(() => {
    if (!running || hidden) return;
    let at = performance.now();
    const spend = () => {
      const now = performance.now();
      clock.left = Math.max(0, clock.left - Math.min(now - at, LONGEST));
      at = now;
    };
    const timer = setInterval(() => {
      spend();
      if (clock.left) return;
      clearInterval(timer);
      onout();
    }, TICK);
    return () => clearInterval(timer);
  });
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<div class="clock" class:low class:still={!running}>
  <span role="timer" aria-label="Your time">{clockText(Math.ceil(clock.left / 1000))}</span>
  {#if stopped}<small>stopped</small>{/if}
  <span class="visually-hidden" role="status">{low ? 'Less than 20 seconds left.' : ''}</span>
</div>

<style>
  .clock { display: flex; align-items: baseline; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: var(--round-chip); font-size: var(--type-18); font-weight: var(--weight-bold); font-variant-numeric: tabular-nums; }
  .still { color: var(--muted); }
  small { font-size: var(--type-13); font-weight: var(--weight-text); }
  .low:not(.still) { background: var(--danger); border-color: transparent; color: var(--bg); }
  @media (max-width: 820px) { .clock { padding: 2px 6px; font-size: var(--type-16); } small { display: none; } }
</style>
