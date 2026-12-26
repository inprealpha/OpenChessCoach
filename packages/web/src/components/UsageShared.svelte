<script lang="ts">
  // Everything that would be sent, or is, for today: nothing about it is left to a description.
  import { usage } from '../lib/usage.svelte.ts';
</script>

<!-- Asked for again as it opens: the app has been used since the page loaded. -->
<details ontoggle={(e) => { if (e.currentTarget.open) void usage.load(); }}>
  <summary>See everything that is sent</summary>
  <p>One list like this for each day you use the app, from the day you say yes:</p>
  <ul>
    {#each usage.sharing?.today ?? [] as line (line)}<li>{line}</li>{/each}
  </ul>
  <p>The random number stands in place of your name. When you stop sharing, your desktop asks for what you sent to be deleted.</p>
</details>

<style>
  details { font-size: var(--type-14); line-height: 1.35; }
  summary { min-height: var(--tap); display: flex; align-items: center; cursor: pointer; font-weight: var(--weight-strong); }
  summary::before { content: '+'; width: 1.1em; }
  details[open] summary::before { content: '−'; }
  summary::-webkit-details-marker { display: none; }
  p { margin: 0 0 6px; }
  ul { margin: 0 0 8px; padding: 0 0 0 1.1em; overflow-wrap: anywhere; }
</style>
