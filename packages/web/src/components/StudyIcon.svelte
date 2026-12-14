<script lang="ts">
  // A shared set of line drawings. The link or button carries the name.
  type Name = 'board' | 'profile' | 'settings' | 'book' | 'play' | 'review' | 'puzzle' | 'plan'
    | 'hint' | 'undo' | 'order' | 'decision' | 'again' | 'compare' | 'right' | 'arrow' | 'flip' | 'import' | 'more';
  let { name, size = 22 }: { name: Name; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
  stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'board'}
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 12h18M12 3v18" />
    <path d="M4 4h8v8H4zM12 12h8v8h-8z" fill="currentColor" opacity=".32" stroke="none" />
  {:else if name === 'profile'}
    <circle cx="12" cy="7" r="4" />
    <path d="M4 21v-1a8 7 0 0 1 16 0v1" />
  {:else if name === 'settings'}
    <path d="M3 5h4m4 0h10M3 12h11m4 0h3M3 19h6m4 0h8" />
    <circle cx="9" cy="5" r="2" /><circle cx="16" cy="12" r="2" /><circle cx="11" cy="19" r="2" />
  {:else if name === 'book'}
    <path d="M12 6Q7 3 2.5 4.5V19Q7 17.5 12 20.5Q17 17.5 21.5 19V4.5Q17 3 12 6V20.5" />
    <path d="M16 4.3v6L18 9l1.5 1.3v-6" fill="currentColor" stroke="none" />
  {:else if name === 'play'}
    <path d="M6 3h12v4c0 5.5-3 8-6 8s-6-2.5-6-8V3zm6 12v5M7 21h10M6 5H2c0 5 2.2 7 5 7M18 5h4c0 5-2.2 7-5 7" />
  {:else if name === 'review'}
    <path d="M3 3v17h18M8 15v-4m5 4V5m5 10V8" />
  {:else if name === 'puzzle'}
    <path d="M3 4h6a3 3 0 1 1 6 0h5v6a3 3 0 1 0 0 6v5h-5a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-6V4Z" />
  {:else if name === 'plan'}
    <path d="M5 17V6l3 3M5 6 2 9m6 11h7c4 0 4-3 4-5V3m-3 3 3-3 3 3" />
    <circle cx="5" cy="20" r="2.5" />
  {:else if name === 'hint'}
    <path d="M9 21h6m-6-3h6m-7-3c0-3-3-3-3-7a7 7 0 1 1 14 0c0 4-3 4-3 7Z" />
  {:else if name === 'undo'}
    <path d="m9 4-7 7 7 7M2 11h13a5 5 0 1 1 0 10h-3" />
  {:else if name === 'order'}
    <path d="M3 6h3c5 0 6 12 11 12h4m-3-3 3 3-3 3M3 18h3c2 0 3-1.5 4-3m4-6c1-1.5 2-3 4-3h3m-3-3 3 3-3 3"/>
  {:else if name === 'decision'}
    <path d="M12 18V12c0-4.5-5-3.5-7-7m-2 5 2-5 5 1m4 4c2-1.5 4.5-1.5 5-5m-5 1 5-1 2 5" />
    <circle cx="12" cy="20" r="2.25" />
  {:else if name === 'again'}
    <path d="M4 4v5h5M4 9a8.5 8.5 0 1 1 0 6"/>
    <circle cx="12" cy="12" r="2.5"/>
  {:else if name === 'compare'}
    <rect x="2" y="6" width="8" height="14" rx="1.5" /><rect x="14" y="4" width="8" height="14" rx="1.5" />
    <path d="M5 11h2m10 2h2" />
  {:else if name === 'flip'}
    <path d="M3 8l4-4 4 4M7 4v16m6-4 4 4 4-4m-4 4V4" />
  {:else if name === 'import'}
    <path d="M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5" />
  {:else if name === 'more'}
    <path d="M4 12h.2m7.7 0h.2m7.7 0h.2" stroke-width="3.4" />
  {:else if name === 'arrow'}
    <path d="M3 12h17m-7-7 7 7-7 7" />
  {:else}
    <path d="m9 6 6 6-6 6" />
  {/if}
</svg>

<style>
  svg { display: block; flex: none; }
</style>
