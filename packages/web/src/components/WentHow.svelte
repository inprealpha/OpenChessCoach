<script lang="ts">
  // What the Player works on and how one game went for it: in its Review, and where a game against the app ends. That such a
  // game isn't counted stands there from the start; the rest comes once the desktop has looked through it.
  import type { Snippet } from 'svelte';
  import type { PlayTopic } from '@chess-coach/shared/traits';
  import { UNCOUNTED, wentSays, WORK, type WorkIn } from '@chess-coach/shared/work';

  let { topic, work, uncounted, link }: { topic: PlayTopic; work: WorkIn | null; uncounted: boolean; /** `stop`: the full stop after it, which mustn't stand alone on a line. */ link: Snippet<[ply: number, move: string, stop: string]> } = $props();

  const says = $derived(work?.topic === topic ? wentSays(work) : []);
</script>

<p>
  <strong>{WORK[topic]}</strong>
  {#if says.length}In this game {#each says as { text, move }, i (i)}{#if move?.onBoard}{@render link(move.ply, text, says[i + 1]?.text === '.' ? '.' : '')}{:else if move}<span>{text}</span>{:else if text !== '.' || !says[i - 1]?.move?.onBoard}{text}{/if}{/each}{/if}
</p>
{#if uncounted}<p class="muted">{UNCOUNTED}</p>{/if}

<style>
  p { margin: 6px 0 14px; line-height: 1.45; text-wrap: pretty; }
  span { white-space: nowrap; }
  p + p { margin-top: -8px; }
</style>
