<!-- An opponent that begins as somebody the Player knows does: whose games to read, and what they show. -->
<script lang="ts" module>
  export interface Winner { site: RatingSite; username: string; side: Side }

  const WIN = { white: '1-0', black: '0-1' };
  /** The last two on Lichess or chess.com to beat the Player, whose side it says. */
  export function lastWinners(games: readonly GameSummary[]): Winner[] {
    const beaten = games.flatMap((g) => ((g.source === 'lichess' || g.source === 'chesscom') && g.result === WIN[otherSide(g.playerSide)] ? [{ site: g.source, username: g.opponent, side: g.playerSide }] : []));
    return beaten.filter((w, i) => beaten.findIndex((o) => o.username === w.username) === i).slice(0, 2);
  }
</script>

<script lang="ts">
  import { otherSide, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
  import type { Somebody } from '@chess-coach/shared/own-openings';
  import type { GameSummary, RatingSite } from '@chess-coach/shared/protocol';
  import { api, ApiError } from '../lib/api.svelte.ts';
  import { howTheyOpen } from '../lib/how-they-open.ts';
  import { profile } from '../lib/profile.svelte.ts';
  import { store } from '../lib/storage.ts';
  import { untrack } from 'svelte';

  let { found = $bindable(null), side = $bindable(), asked = false, winners, onfound }: { found: Somebody | null; side: Side; /** The Player came here for this. */ asked?: boolean; /** Who beat the Player last: after a loss, half of the new Players came here to type that name. */ winners: readonly Winner[]; onfound: (somebody: Somebody) => void } = $props();

  let site = $state<RatingSite>(untrack(() => profile.profile?.ratingSource?.site) ?? 'lichess');
  let username = $state('');
  /** How many of their games are read so far; null while none are being read. */
  let reading = $state<number | null>(null);
  let failed = $state('');
  let input = $state<HTMLInputElement>();
  let result = $state<HTMLParagraphElement>();
  let row = $state<HTMLElement>();
  let open = $state(untrack(() => asked));
  /** Counts the names, so that what comes in for an earlier one is dropped. */
  let run = 0;
  $effect(() => stop);
  // Whoever it was last time is probably who it is this time.
  void store.get<{ site: RatingSite; username: string }>('somebody').then((last) => {
    if (last && !username) ({ site, username } = last);
  });

  /** Another name than the one being read: the desktop drops that once the next is asked for. */
  function stop(): void {
    run++;
    reading = null;
    failed = '';
  }

  async function find(): Promise<void> {
    const who = { site, username: username.trim() };
    if (!who.username || reading !== null) return;
    stop();
    const mine = run;
    // What comes of it stands under the name, where Safari's keyboard and address were.
    if (touch()) input?.blur();
    reading = 0;
    try {
      const somebody = await api.request('play.somebody', who, undefined, (done) => { if (mine === run) reading = done; });
      if (mine !== run) return;
      reading = null;
      found = somebody;
      onfound(somebody);
      void store.set('somebody', who);
      requestAnimationFrame(() => {
        result?.focus({ preventScroll: true });
        result?.parentElement?.scrollIntoView({ block: 'nearest' });
      });
    } catch (err) {
      if (mine !== run) return;
      reading = null;
      failed = err instanceof ApiError ? err.message : 'Their games couldn’t be read.';
    }
  }

  const said = $derived(reading !== null ? (reading ? `Reading their games… ${reading} so far.` : 'Reading their games…') : api.state === 'offline' ? 'This needs your desktop.' : failed);

  const touch = () => matchMedia('(pointer: coarse)').matches;
  function leave(): void {
    found = null;
    open = true;
    // On a phone the keyboard would come unasked, and Safari's address over the name.
    requestAnimationFrame(() => (touch() ? row?.closest('details')?.querySelector('summary') : input)?.focus({ preventScroll: true }));
  }

  const theirs = $derived(SIDE_NAMES[otherSide(side)]);
  // What opens, and what is said about it, comes in behind the button at the foot of a phone.
  $effect(() => {
    void failed;
    if (open && row) row.scrollIntoView({ block: 'nearest' });
  });
</script>

{#if found}
  <div class="somebody">
    <p bind:this={result} tabindex="-1"><strong>Begins like {found.name}.</strong> {howTheyOpen(found, side) || `Too few of their games show how they open with ${theirs}.`}</p>
    <p class="muted">Where they have played before, your opponent plays what they did. After that it plays like anybody of that strength.</p>
    <button type="button" class="secondary" onclick={leave}>Somebody else</button>
  </div>
{:else}
  <details class="somebody" bind:open>
    <summary>First moves like somebody you know</summary>
    <p class="muted">A friend, or whoever you meet next. Your opponent begins as they do in their public games. They don’t hear of it.</p>
    <div class="row" bind:this={row}>
      <select bind:value={site} aria-label="Where they play" onchange={stop}>
        <option value="lichess">Lichess</option>
        <option value="chesscom">chess.com</option>
      </select>
      <!-- Enter looks them up, rather than starting the game without them. -->
      <input bind:this={input} bind:value={username} aria-label="Their username" placeholder="Their username" autocomplete="off" autocapitalize="none" spellcheck="false" oninput={stop}
        onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} />
      <button type="button" class="find" onclick={find} disabled={!username.trim() || reading !== null || api.state !== 'online'}>Find</button>
    </div>
  </details>
  <!-- In the place of the line over the names, which stay where they are: under them it was behind the button at the foot of a phone. -->
  <p role="status" class="said" class:failed={Boolean(failed)}>{said}</p>
  <!-- Outside the fold: Players took that for an invitation to a real person. -->
  {#if winners.length}
    <div class="winners" role="group" aria-labelledby="winners-title">
      <span class="muted" class:visually-hidden={said} id="winners-title">Or like the last to beat you:</span>
      {#each winners as w (w.username)}<button type="button" class="secondary" disabled={reading !== null || api.state !== 'online'} onclick={() => { ({ site, username, side } = w); void find(); }}>{w.username}</button>{/each}
    </div>
  {/if}
{/if}

<style>
  .somebody { min-width: 0; scroll-margin-bottom: 5rem; }
  .somebody p { margin: 0; padding-block: 4px; overflow-wrap: anywhere; }
  .said { margin: 0; overflow-wrap: anywhere; }
  .said, .winners > span { padding-block: 4px; font-size: var(--type-14); line-height: 1.4; }
  .somebody p:focus { outline: none; }
  summary { display: flex; align-items: center; min-height: var(--tap); font-weight: var(--weight-strong); cursor: pointer; }
  /* Clear of that button, with two lines for what is said. */
  .row { display: flex; gap: 0.4rem; padding-block: 4px; scroll-margin-bottom: calc(5rem + 48px); }
  .winners { display: flex; flex-wrap: wrap; align-items: center; column-gap: 0.4rem; padding-bottom: 4px; }
  .winners > span { flex: 1 0 100%; }
  .winners button { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
  .row input { flex: 1; min-width: 0; }
  .row select { min-width: 0; }
  select, input { min-height: 44px; font-size: var(--type-16); }
  p:empty { display: none; }
</style>
