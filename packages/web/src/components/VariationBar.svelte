<script lang="ts">
  // The way back while the Player tries their own line on a board that shows a position to learn
  // from (docs/design/interface-guidelines.md, Exploring a position). A screen places it twice:
  // in its header line, which shows it on a phone, where the panel has no
  // row to spare; and at the top of its panel, which shows it everywhere else.
  import { narrow } from '../lib/narrow.svelte.ts';

  interface Props {
    /** The button's words, such as "Back to the game". */
    back: string;
    onback: () => void;
    place: 'header' | 'panel';
  }
  let { back, onback, place }: Props = $props();
</script>

{#if place === 'header' && narrow.on}
  <button type="button" class="back" onclick={onback}>{back}</button>
{:else if place === 'panel' && !narrow.on}
  <div class="variation-bar" role="group" aria-label="Your own line">
    <span>Your own line</span>
    <button type="button" class="back" onclick={onback}>{back}</button>
  </div>
{/if}
