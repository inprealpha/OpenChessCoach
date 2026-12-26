<script lang="ts">
  // A line of text to copy, shown whole so that the Player sees what they copy.
  let { text, label }: { text: string; label: string } = $props();
  // The browser has no clipboard on a plain Wi-Fi address: there the line is selected with one tap.
  const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard);
  let copied = $state('');

  async function copy(): Promise<void> {
    copied = await navigator.clipboard.writeText(text).then(() => 'Copied.', () => 'Could not copy. Select the line instead.');
  }
</script>

<code>{text}</code>
{#if canCopy}
  <button type="button" class="secondary" onclick={copy}>{label}</button>
  <span role="status">{copied}</span>
{/if}

<style>
  code { display: block; width: fit-content; margin: 8px 0; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--round-chip); font: 500 var(--type-12)/1.45 var(--mono); overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
  button { min-height: var(--tap); }
  span { margin-left: 8px; font-size: var(--type-14); }
</style>
