<script lang="ts">
  // Three moves for one position, and which of them lose something: the Player marks those, then hears
  // about each, the ones they got wrong first. No Engine and no Coach is asked: the lines come along.
  import { otherSide, playLine, SIDE_NAMES } from '@chess-coach/shared/chess';
  import type { AnsweredMove } from '@chess-coach/shared/protocol';
  import { losesSomething } from '@chess-coach/shared/second-chance';
  import { narrow } from '../lib/narrow.svelte.ts';
  import { whatItLoses } from '../lib/wrong-try.ts';
  import MoveRow from './MoveRow.svelte';

  let { three, marked, over, shown, onmark, onpick }: {
    three: readonly AnsweredMove[];
    /** The moves the Player says lose something, in UCI. */
    marked: readonly string[];
    over: boolean;
    /** The moves on the board from the position on, in UCI. */
    shown: readonly string[];
    onmark: (uci: string) => void;
    /** Puts a move's line on the board, up to its move `at`, from 0. */
    onpick: (answered: AnsweredMove, at: number) => void;
  } = $props();

  const wrong = (m: AnsweredMove) => losesSomething(m) !== marked.includes(m.move.uci);
  const right = $derived(three.filter((m) => !wrong(m)).length);
  const them = $derived(SIDE_NAMES[otherSide(three[0]!.move.side)]);
</script>

{#if over}
  <p class="lead"><strong>{right === 3 ? 'All three right.' : `${right || 'None'} of 3 right.`}</strong></p>
  {#each [...three].sort((a, b) => Number(wrong(b)) - Number(wrong(a))) as m (m.move.uci)}
    {@const loses = losesSomething(m)}
    {@const line = [m.move.uci, ...m.replies]}
    <div class="judged">
      <MoveRow name={loses ? 'Loses' : 'Safe'} label={`${m.move.san}, ${loses ? 'loses something' : 'safe'}`} moves={playLine(m.move.fenBefore, line.slice(0, narrow.on ? 4 : 5))}
        current={shown.length && shown.every((uci, i) => uci === line[i]) ? shown.length - 1 : undefined} onpick={(at) => onpick(m, at)} />
      {#if loses || wrong(m)}<p>{#if wrong(m)}<b>{loses ? 'You missed this one.' : `You marked it, but ${them} wins nothing.`}</b>{/if} {loses ? whatItLoses(m) : ''}</p>{/if}
    </div>
  {/each}
{:else}
  <p class="lead"><strong>Which of {SIDE_NAMES[three[0]!.move.side]}’s moves lose something?</strong></p>
  <div class="three" role="group" aria-label="Moves that lose something">
    {#each three as { move } (move.uci)}
      <button type="button" aria-pressed={marked.includes(move.uci)} onclick={() => onmark(move.uci)}>{move.san}</button>
    {/each}
  </div>
{/if}

<style>
  .three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0.6rem 0; }
  .three button { min-height: 52px; font-size: 1.15rem; font-weight: 680; border: 2px solid var(--line); background: none; color: var(--text); }
  .three button[aria-pressed='true'] { border-color: var(--arrow-threat); background: color-mix(in srgb, var(--arrow-threat) 14%, transparent); }
  .three button[aria-pressed='true']::before { content: '✗ ' / ''; color: var(--arrow-threat); }
  .judged { border-top: 1px solid var(--line); }
</style>
