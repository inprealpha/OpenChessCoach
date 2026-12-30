<script lang="ts">
  // What the Player works on and how one game went for it: in its Review, and where a game against the app ends.
  import type { Snippet } from 'svelte';
  import { wentSays, WORK, type WorkIn } from '@chess-coach/shared/work';

  let { work, link }: { work: WorkIn; /** `stop`: the full stop after it, which mustn't stand alone on a line. */ link: Snippet<[ply: number, move: string, stop: string]> } = $props();

  const says = $derived(wentSays(work));
</script>

<p>
  <strong>{WORK[work.topic]}</strong>
  In this game {#each says as { text, move }, i (i)}{#if move?.onBoard}{@render link(move.ply, text, says[i + 1]?.text === '.' ? '.' : '')}{:else if move}<span>{text}</span>{:else if text !== '.' || !says[i - 1]?.move?.onBoard}{text}{/if}{/each}
</p>

<style>
  p { margin: 6px 0 14px; line-height: 1.45; text-wrap: pretty; }
  span { white-space: nowrap; }
</style>
