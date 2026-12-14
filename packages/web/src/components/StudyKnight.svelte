<!-- The knight on the book cover, with the same silhouette at the top of every page. -->
<script lang="ts">
  let { small = false }: { small?: boolean } = $props();
</script>

<svg viewBox="0 0 180 180" aria-hidden="true" fill="currentColor" width={small ? 32 : 180} height={small ? 32 : 180}>
  <path fill-rule="evenodd" d="M26 86 17 69l36-45 1-21 23 17C139 12 164 75 156 141h-14c7-54-10-94-52-104 35 20 46 53 35 104H43c1-30 46-42 43-76L47 92 26 86ZM68 46a5 5 0 1 0-10 0 5 5 0 1 0 10 0Z" />
  <path d="M39 149h109l11 19H28l11-19Z" />
  {#if !small}
    <path fill="var(--gold)" d="M71 26 56 10l10 17-8 11ZM84 78c-5 27-37 35-41 63h15c2-23 23-31 26-63ZM38 88l11-4 23-17-24 25ZM39 149h13l-7 19H28Z" />
    <path fill="var(--felt)" d="m29 70 4-4 4 2-6 5ZM77 37 55 41l10-6Z" />
    <path fill="none" stroke="var(--felt)" stroke-width="2.3" d="M130 44l11-7M140 59l13-5m-7 21 14-4m-11 21 14-2m-13 19h13m-13 17 14 1" />
    <path d="M63 133c7-14 27-25 31-47m-24 47c12-16 31-24 32-44m-24 44c13-12 27-21 30-34m-20 34c10-8 18-11 22-21" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round" />
  {/if}
</svg>

<style>
  svg { display: block; flex: none; width: 100%; height: auto; }
</style>
