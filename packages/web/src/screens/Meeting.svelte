<script lang="ts">
  // The first meeting: what the app found in the Player's games, read once and before anything else. How they play,
  // what goes well, what keeps going wrong with its board, and one button that starts on it. The numbers come from the
  // desktop (shared/meeting.ts), with or without a Coach.
  import type { Meeting } from '@chess-coach/shared/meeting';
  import Board from '../components/Board.svelte';
  import { api, isOffline } from '../lib/api.svelte.ts';
  import { gameAt } from '../lib/game-words.ts';
  import { router } from '../lib/router.svelte.ts';
  import { chanceLink } from '../lib/starts.ts';
  import Icon from '../score/Icon.svelte';

  let meeting = $state.raw<Meeting | null>(null);
  let failed = $state(false);
  $effect(() => {
    if (api.state !== 'online' || meeting) return;
    failed = false;
    void api.request('play.readMeeting', {}).then((m) => (meeting = m), (err) => (failed = !isOffline(err)));
  });

  const contentShown = router.loadsLater();
  $effect(() => {
    if (meeting || failed || api.state === 'offline') contentShown();
  });

  const wrong = $derived(meeting?.wrong);
  const board = $derived(wrong?.board);
  const next = $derived(wrong?.again ? { href: chanceLink(wrong.again), text: 'Find a better move' }
    : wrong?.game ? { href: gameAt(wrong.game), text: 'Look at the last of these games' }
    : { href: '#/second-chances', text: 'Try a second chance' });
</script>

<section class="screen meeting" class:pictured={board}>
  <h1>{meeting ? `Your last ${meeting.games} games` : 'What your games show'}</h1>
  {#if !meeting}
    <p class="muted" role="status">{failed ? 'Your desktop couldn’t work this out. Open it again from the main menu.' : api.state === 'offline' ? 'This needs your desktop.' : 'Counting…'}</p>
  {:else}
    <div class="said">
      {#if meeting.who}<h2>How you play</h2><p>{meeting.who}</p>{/if}
      {#if meeting.well}<h2>What goes well</h2><p><strong>{meeting.well.title}.</strong> {meeting.well.says}</p>{/if}
      <h2>What keeps going wrong</h2>
      {#if wrong}<p><strong>{wrong.title}.</strong> {wrong.says}</p>{:else}<p>No move that chance doesn’t explain. So start with your own latest mistakes.</p>{/if}
    </div>
    {#if board}
      <div class="art">
        <Board fen={board.fen} orientation={board.side} movable="none" refusal="Press the button to play from here."
          arrows={board.played ? [{ from: board.played.uci.slice(0, 2), to: board.played.uci.slice(2, 4), kind: 'wrong', label: `Went wrong: ${board.played.san}` }] : []} />
      </div>
    {/if}
    {#if meeting.also}<p class="also"><strong>{meeting.also.title}.</strong> {meeting.also.says}</p>{/if}
    <div class="next">
      <a class="button" href={next.href}>{next.text} <Icon name="arrow" /></a>
    </div>
    <a class="all" href="#/profile">Everything counted is under How you play</a>
  {/if}
</section>

<style>
  .meeting { display: grid; gap: 18px clamp(24px, 5vw, 64px); max-width: 640px; padding-block: clamp(18px, 4dvh, 44px); }
  h1 { padding-bottom: 8px; border-bottom: 2px solid var(--text); }
  h2 { margin: 22px 0 6px; font-size: var(--type-18); }
  h2:first-child { margin-top: 0; }
  p { margin: 0; line-height: 1.45; text-wrap: pretty; }
  .next .button { width: 100%; gap: 9px; min-height: 48px; }
  .all { display: flex; align-items: center; justify-content: center; min-height: var(--tap); font-size: var(--type-14); text-align: center; }
  @media (min-width: 821px) {
    .pictured { grid-template-columns: minmax(0, min(500px, 100dvh - 220px)) minmax(0, 1fr); grid-template-rows: repeat(4, auto) 1fr; max-width: 1040px; }
    .pictured h1 { grid-column: 1 / -1; }
    .pictured .art { grid-area: 2 / 1 / 6 / 2; }
    .pictured :is(.said, .also, .next, .all) { grid-column: 2; }
    .all { align-self: start; margin-top: -12px; }
    .also { margin-top: -8px; }
  }
  @media (max-width: 820px) {
    /* The way on stays in sight while they read. */
    .next { order: 1; position: sticky; bottom: 0; margin-inline: -0.75rem; padding: 10px 0.75rem calc(10px + var(--safe-bottom)); border-top: 1px solid var(--line); background: var(--bg); }
  }
</style>
