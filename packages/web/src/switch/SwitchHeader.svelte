<script lang="ts">
  import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import FlipButton from '../components/FlipButton.svelte';
  import { api } from '../lib/api.svelte.ts';

  let { title, back, previous = 'Pairs', action, label, board }: {
    title: string;
    back?: () => void;
    previous?: string;
    action: () => void;
    label: string;
    board?: { orientation: Side; flip: () => void };
  } = $props();
  let menu = $state<HTMLDialogElement>();
</script>

{#snippet arrow()}
  <svg width="17" height="16" viewBox="0 0 17 16" aria-hidden="true">
    <path d="M2 8h14M8 1L1 8l7 7" fill="none" stroke="currentColor" stroke-width="2"/>
  </svg>
{/snippet}

<header class="os-bar">
  {#if back}
    <button onclick={back}>{@render arrow()}{previous}</button>
  {:else}
    <a href="#/learn">{@render arrow()}Learn</a>
  {/if}
  <h1>
    <button aria-haspopup="dialog" onclick={() => menu?.showModal()}>
      {title}
      <svg width="12" height="10" viewBox="0 0 12 10" aria-hidden="true">
        <path d="M1 2l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6"/>
      </svg>
    </button>
  </h1>
  <button class="os-link" onclick={action}>{label}</button>
</header>

<dialog class="os-menu" bind:this={menu} aria-label="Main menu">
  <span role="status" aria-label="Connection">{api.state === 'online' ? 'Desktop connected' : 'Desktop offline'}</span>
  <nav aria-label="OpenChessCoach">
    {#if board}
      <div class="os-flip">
        <FlipButton onflip={() => { menu?.close(); board.flip(); }} />
        <span>{SIDE_NAMES[board.orientation]} at bottom</span>
      </div>
    {/if}
    <a href="#/">OpenChessCoach</a>
    <a href="#/learn">Learn</a>
    <a href="#/board">Board</a>
    <a href="#/profile">Player Profile</a>
    <a href="#/settings">Settings</a>
  </nav>
  <form method="dialog"><button class="os-cta">Back to practice</button></form>
</dialog>
