<script lang="ts">
  import { SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import FlipButton from '../components/FlipButton.svelte';
  import ReviewReturn from '../components/ReviewReturn.svelte';
  import Icon from '../score/Icon.svelte';
  import { api } from '../lib/api.svelte.ts';

  let { title, back, previous = 'Pairs', action, label, board, onreview }: {
    title: string;
    back?: () => void;
    previous?: string;
    action: () => void;
    label: string;
    onreview?: () => void;
    board?: { orientation: Side; flip: () => void };
  } = $props();
  let menu = $state<HTMLDialogElement>();
</script>

<header class="os-bar">
  {#if onreview}
    <ReviewReturn onback={onreview} />
  {:else if back}
    <button onclick={back}><Icon name="left" size={19} />{previous}</button>
  {:else}
    <a href="#/learn"><Icon name="left" size={19} />Learn</a>
  {/if}
  <h1>
    <button aria-haspopup="dialog" onclick={() => menu?.showModal()}>
      {title}<Icon name="down" size={15} />
    </button>
  </h1>
  <div class="os-nav">
    {#if onreview && back}
      <button onclick={back}>{previous}</button>
      <button aria-label={label} title={label} onclick={action}>
        <Icon name="retry" size={19} /><span>{label}</span>
      </button>
    {:else}
      <button onclick={action}>{label}</button>
    {/if}
  </div>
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
