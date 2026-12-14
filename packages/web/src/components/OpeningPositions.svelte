<script lang="ts">
  import { INITIAL_FEN } from '@chess-coach/shared/chess';
  import { numberedMoves } from '@chess-coach/shared/engine-lines';
  import StudyIcon from './StudyIcon.svelte';

  let { played, onstart }: { played: string[]; onstart: (moves: string[]) => void } = $props();

  // A few starting lines from data/openings.json (Lichess, CC0). Keep this
  // small set local so a free Board doesn't have to load the entire book.
  const openings = [
    ['Italian Game', 'e2e4 e7e5 g1f3 b8c6 f1c4'],
    ['Queen’s Gambit', 'd2d4 d7d5 c2c4'],
    ['Sicilian Defence', 'e2e4 c7c5'],
    ['French Defence', 'e2e4 e7e6'],
    ['Ruy Lopez', 'e2e4 e7e5 g1f3 b8c6 f1b5'],
    ['Caro-Kann Defence', 'e2e4 c7c6'],
    ['London System', 'd2d4 g8f6 g1f3 g7g6 c1f4'],
    ['English Opening', 'c2c4'],
  ] as const;
  const matching = $derived(openings.filter(([, line]) => !played.length || line.startsWith(played.join(' ') + ' ')));
</script>

{#if matching.length}
  <nav aria-label={played.length ? 'Continue an opening' : 'Start from an opening'}>
    {#if played.length}<h3>Continue an opening</h3>{/if}
    {#each matching as [name, line] (name)}
      {@const moves = line.split(' ')}
      <button type="button" onclick={() => onstart(moves.slice(played.length))}>
        <strong>{name}</strong>
        <small>{numberedMoves(INITIAL_FEN, moves).slice(played.length).map((m) => m.label).join(' ')}</small>
        <StudyIcon name="right" size={16} />
      </button>
    {/each}
  </nav>
{/if}

<style>
  nav { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
  h3 { margin: 0; padding: 0.5rem 0.75rem; font-size: 0.825rem; background: var(--soft); }
  button {
    display: grid; grid-template-columns: 1fr auto; gap: 0.25rem;
    align-items: center; text-align: left; padding: 0.75rem;
    background: none; color: var(--text); width: 100%; outline-offset: -3px;
    border-bottom: var(--hair) solid var(--line); border-radius: 0; font-size: 0.875rem;
  }
  button:hover, button:focus-visible { background: var(--soft); }
  small { color: var(--muted); font-size: 0.8rem; font-weight: 400; }
  button :global(svg) { grid-area: 1 / 2 / 3 / 3; color: var(--accent); }
</style>
