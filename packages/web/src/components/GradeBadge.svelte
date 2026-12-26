<script lang="ts">
  import type { MoveGrade } from '@chess-coach/shared/grader';
  import Icon from '../score/Icon.svelte';
  import { GRADE_LOOK } from '../lib/grades.ts';
  let { grade }: { grade: MoveGrade } = $props();
  // The same colors as the Move Grade symbols on the board.
  const look = $derived(GRADE_LOOK[grade]);
</script>

<span class="grade" title={`Move Grade: ${grade}`} style:background={look.light} style:color={look.dark}>
  {#if 'icon' in look}<Icon name={look.icon} size={12} />{:else}<span aria-hidden="true">{look.symbol}</span>{/if}
  {grade}
</span>

<style>
  .grade {
    display: inline-flex;
    gap: 0.25em;
    align-items: center;
    font-size: var(--type-13);
    font-weight: var(--weight-strong);
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    white-space: nowrap;
  }
</style>
