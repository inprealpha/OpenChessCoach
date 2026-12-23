<script lang="ts">
  // The app's three places, in a desktop's header on every screen. On a phone the main menu holds them.
  let { current, onlearn }: {
    current?: 'Learn' | 'Play' | 'Games';
    /** From a Review: practice is a visit, with a way back to it. */
    onlearn?: (e: MouseEvent) => void;
  } = $props();
  const PLACES = [
    { name: 'Learn', href: '#/learn' },
    { name: 'Play', href: '#/engine-game' },
    { name: 'Games', href: '#/games' },
  ];
</script>

<nav aria-label="Places">
  {#each PLACES as p (p.href)}
    <a href={p.href} aria-current={p.name === current ? 'page' : undefined} onclick={p.name === 'Learn' ? onlearn : undefined}>{p.name}</a>
  {/each}
</nav>

<style>
  nav { display: flex; align-self: stretch; gap: clamp(1rem, 2.6vw, 2.4rem); margin-left: clamp(1.5rem, 5vw, 4.5rem); }
  a { display: flex; align-items: center; color: var(--text); font-size: 15px; font-weight: 530; letter-spacing: normal; text-decoration: none; }
  a:hover { box-shadow: inset 0 -3px var(--line); text-decoration: none; }
  a[aria-current] { font-weight: 700; box-shadow: inset 0 -3px var(--text); }
  @media (max-width: 820px) { nav { display: none; } }
</style>
