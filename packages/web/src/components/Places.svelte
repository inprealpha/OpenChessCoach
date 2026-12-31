<script lang="ts">
  // The app's places, in a desktop's header on every screen. On a phone the main menu holds them.
  let { route, onpractice }: {
    /** The screen shown now, by its route's name. */
    route: string;
    /** From a Review: practice is a visit, with a way back to it. */
    onpractice?: (e: MouseEvent) => void;
  } = $props();
  const PLACES = [
    { name: 'Second chances', href: '#/second-chances', routes: ['second-chances'], practice: true },
    { name: 'Lessons', href: '#/lessons', routes: ['lessons', 'lesson', 'play-out', 'pupil'], practice: true },
    { name: 'Puzzles', href: '#/puzzles', routes: ['puzzles'], practice: true },
    { name: 'Play', href: '#/engine-game', routes: ['engine-game'] },
    { name: 'Games', href: '#/games', routes: ['games', 'review', 'board'] },
  ];
</script>

<nav aria-label="Places">
  {#each PLACES as p (p.href)}
    <a href={p.href} aria-current={p.routes.includes(route) ? 'page' : undefined} onclick={p.practice ? onpractice : undefined}>{p.name}</a>
  {/each}
</nav>

<style>
  nav { display: flex; align-self: stretch; gap: clamp(.8rem, 2.2vw, 2rem); margin-left: clamp(1rem, 4vw, 4rem); white-space: nowrap; }
  a { display: flex; align-items: center; color: var(--text); font-size: var(--type-15); font-weight: var(--weight-medium); letter-spacing: normal; text-decoration: none; }
  a:hover { box-shadow: inset 0 -3px var(--line); text-decoration: none; }
  a[aria-current] { font-weight: var(--weight-bold); box-shadow: inset 0 -3px var(--text); }
  @media (max-width: 820px) { nav { display: none; } }
</style>
